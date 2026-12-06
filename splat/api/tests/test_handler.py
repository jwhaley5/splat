import json
import os
import sys
from pathlib import Path

os.environ.update(
    AWS_DEFAULT_REGION="us-east-1",
    AWS_REGION="us-east-1",
    AWS_ACCESS_KEY_ID="test",
    AWS_SECRET_ACCESS_KEY="test",
    BUCKET="scans-test",
    TABLE_NAME="scans-test",
)

import boto3
import pytest
from moto import mock_aws

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

ME, YOU = "sub-me", "sub-you"


@pytest.fixture
def api():
    with mock_aws():
        boto3.client("s3").create_bucket(Bucket="scans-test")
        boto3.client("dynamodb").create_table(
            TableName="scans-test",
            BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[
                {"AttributeName": "ownerSub", "AttributeType": "S"},
                {"AttributeName": "scanId", "AttributeType": "S"},
            ],
            KeySchema=[
                {"AttributeName": "ownerSub", "KeyType": "HASH"},
                {"AttributeName": "scanId", "KeyType": "RANGE"},
            ],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "by-scan",
                    "KeySchema": [{"AttributeName": "scanId", "KeyType": "HASH"}],
                    "Projection": {"ProjectionType": "ALL"},
                }
            ],
        )
        import importlib

        import handler

        yield importlib.reload(handler)


def call(api, route, sub=ME, scan_id=None, body=None):
    event = {
        "routeKey": route,
        "pathParameters": {"id": scan_id} if scan_id else None,
        "body": json.dumps(body) if body is not None else None,
        "requestContext": {"authorizer": {"jwt": {"claims": {"sub": sub}}}} if sub else {},
    }
    response = api.handler(event, None)
    return response["statusCode"], json.loads(response["body"])


def upload(api, scan_id="100-aaa", sub=ME, **body):
    return call(api, "POST /scans/{id}/upload", sub, scan_id, body or {"name": "Kitchen", "createdAt": "2026-12-06T10:00:00Z", "durationSeconds": 61.5})


def test_no_user_is_unauthorized(api):
    assert call(api, "GET /scans", sub=None)[0] == 401


def test_upload_records_owner_and_returns_links(api):
    status, body = upload(api)
    assert status == 200 and body["videoUrl"].startswith("https://") and "posesUrl" in body
    status, listing = call(api, "GET /scans")
    assert status == 200
    assert [scan["id"] for scan in listing["scans"]] == ["100-aaa"]
    scan = listing["scans"][0]
    assert scan["name"] == "Kitchen" and scan["durationSeconds"] == 61.5 and scan["state"] == "not_uploaded"


def test_empty_list_succeeds(api):
    assert call(api, "GET /scans") == (200, {"scans": []})


def test_list_shows_only_my_scans_newest_first(api):
    upload(api, "100-aaa", ME, name="Old", createdAt="2026-12-01T00:00:00Z")
    upload(api, "200-bbb", ME, name="New", createdAt="2026-12-05T00:00:00Z")
    upload(api, "300-ccc", YOU, name="Not mine", createdAt="2026-12-06T00:00:00Z")
    names = [scan["name"] for scan in call(api, "GET /scans")[1]["scans"]]
    assert names == ["New", "Old"]
    assert [scan["name"] for scan in call(api, "GET /scans", sub=YOU)[1]["scans"]] == ["Not mine"]


def test_other_user_cannot_read_rename_or_get_links(api):
    upload(api)
    assert call(api, "GET /scans/{id}", YOU, "100-aaa")[0] == 404
    assert call(api, "PATCH /scans/{id}", YOU, "100-aaa", {"name": "Hijacked"})[0] == 404
    assert call(api, "GET /scans/{id}", ME, "100-aaa")[0] == 200
    assert call(api, "GET /scans", ME)[1]["scans"][0]["name"] == "Kitchen"


def test_identifier_owned_by_another_user_is_refused(api):
    upload(api, "100-aaa", ME)
    status, body = upload(api, "100-aaa", YOU)
    assert status == 409 and "videoUrl" not in body


def test_repeating_an_upload_keeps_the_scan_and_updates_the_name(api):
    upload(api, "100-aaa", ME, name="First")
    upload(api, "100-aaa", ME, name="Second")
    scans = call(api, "GET /scans")[1]["scans"]
    assert len(scans) == 1 and scans[0]["name"] == "Second"


def test_rename(api):
    upload(api)
    assert call(api, "PATCH /scans/{id}", ME, "100-aaa", {"name": "  Living room  "}) == (200, {"id": "100-aaa", "name": "Living room"})
    assert call(api, "GET /scans")[1]["scans"][0]["name"] == "Living room"
    assert call(api, "PATCH /scans/{id}", ME, "100-aaa", {"name": "   "})[0] == 400
    assert call(api, "PATCH /scans/{id}", ME, "999-zzz", {"name": "x"})[0] == 404


def test_unsafe_identifier_is_rejected(api):
    assert call(api, "GET /scans/{id}", ME, "../other")[0] == 400
    assert call(api, "POST /scans/{id}/upload", ME, "a/b", {})[0] == 400


def test_status_for_owner_reads_the_status_file_and_signs_the_splat(api):
    upload(api)
    s3 = boto3.client("s3")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/input/scan.mov", Body=b"x")
    status, body = call(api, "GET /scans/{id}", ME, "100-aaa")
    assert status == 200 and body["state"] == "queued" and "uploadedAt" in body
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/status.json", Body=json.dumps({"state": "ready"}).encode())
    body = call(api, "GET /scans/{id}", ME, "100-aaa")[1]
    assert body["state"] == "ready" and body["splatUrl"].startswith("https://")


def test_bad_body_is_rejected(api):
    event = {"routeKey": "POST /scans/{id}/upload", "pathParameters": {"id": "1-a"}, "body": "{not json",
             "requestContext": {"authorizer": {"jwt": {"claims": {"sub": ME}}}}}
    assert api.handler(event, None)["statusCode"] == 400
