import json
import os
import sys
from pathlib import Path

os.environ.update(AWS_DEFAULT_REGION="us-east-1", AWS_ACCESS_KEY_ID="t", AWS_SECRET_ACCESS_KEY="t")

import boto3
import pytest
from moto import mock_aws

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import claim_scans


@pytest.fixture
def aws():
    with mock_aws():
        s3 = boto3.client("s3")
        s3.create_bucket(Bucket="scans-bucket")
        boto3.client("dynamodb").create_table(
            TableName="t",
            BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "scanId", "AttributeType": "S"}, {"AttributeName": "ownerSub", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "scanId", "KeyType": "HASH"}],
            GlobalSecondaryIndexes=[{"IndexName": "by-owner", "KeySchema": [{"AttributeName": "ownerSub", "KeyType": "HASH"}, {"AttributeName": "scanId", "KeyType": "RANGE"}], "Projection": {"ProjectionType": "ALL"}}],
        )
        yield s3, boto3.resource("dynamodb").Table("t")


def upload(s3, scan_id, with_video=True, status=None, summary=None):
    if with_video:
        s3.put_object(Bucket="scans-bucket", Key=f"scans/{scan_id}/input/scan.mov", Body=b"x")
    if status:
        s3.put_object(Bucket="scans-bucket", Key=f"scans/{scan_id}/status.json", Body=json.dumps(status).encode())
    if summary:
        s3.put_object(Bucket="scans-bucket", Key=f"scans/{scan_id}/output/summary.json", Body=json.dumps(summary).encode())


def test_dry_run_changes_nothing(aws):
    s3, table = aws
    upload(s3, "1-aaa")
    assert claim_scans.claim(s3, table, "scans-bucket", "me", apply=False) == ["1-aaa"]
    assert table.scan()["Items"] == []


def test_claims_uploaded_scans_with_their_results(aws):
    s3, table = aws
    upload(s3, "1-aaa", status={"state": "ready", "stage": "done", "updatedAt": "2026-12-06T00:00:00+00:00"},
           summary={"duration_seconds": 61.5, "dimensions": {"metric": True, "width_m": 5.1}})
    upload(s3, "2-bbb")
    claim_scans.claim(s3, table, "scans-bucket", "me", apply=True)
    items = {item["scanId"]: item for item in table.scan()["Items"]}
    assert set(items) == {"1-aaa", "2-bbb"}
    assert items["1-aaa"]["ownerSub"] == "me" and items["1-aaa"]["state"] == "ready"
    assert str(items["1-aaa"]["durationSeconds"]) == "61.5" and str(items["1-aaa"]["dimensions"]["width_m"]) == "5.1"
    assert items["2-bbb"]["state"] == "queued"


def test_running_twice_changes_nothing_and_never_takes_another_users_scan(aws):
    s3, table = aws
    upload(s3, "1-aaa")
    upload(s3, "2-bbb")
    table.put_item(Item={"ownerSub": "someone-else", "scanId": "2-bbb", "name": "Theirs", "createdAt": "x", "state": "ready", "updatedAt": "x"})
    assert claim_scans.claim(s3, table, "scans-bucket", "me", apply=True) == ["1-aaa"]
    assert claim_scans.claim(s3, table, "scans-bucket", "me", apply=True) == []
    owners = {item["scanId"]: item["ownerSub"] for item in table.scan()["Items"]}
    assert owners == {"1-aaa": "me", "2-bbb": "someone-else"}


def test_ignores_folders_with_no_uploaded_video(aws):
    s3, table = aws
    upload(s3, "exp-a", with_video=False, summary={"gaussians": 1})
    upload(s3, "3-ccc")
    assert claim_scans.claim(s3, table, "scans-bucket", "me", apply=True) == ["3-ccc"]


def test_skipped_scans_are_left_alone(aws):
    s3, table = aws
    upload(s3, "1-aaa")
    upload(s3, "2-bbb")
    assert claim_scans.claim(s3, table, "scans-bucket", "me", apply=True, skip=frozenset({"1-aaa"})) == ["2-bbb"]
