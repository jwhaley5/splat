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
                {"AttributeName": "scanId", "AttributeType": "S"},
                {"AttributeName": "ownerSub", "AttributeType": "S"},
            ],
            KeySchema=[{"AttributeName": "scanId", "KeyType": "HASH"}],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "by-owner",
                    "KeySchema": [
                        {"AttributeName": "ownerSub", "KeyType": "HASH"},
                        {"AttributeName": "scanId", "KeyType": "RANGE"},
                    ],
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


def test_repeating_an_upload_keeps_the_scan_and_the_name_saved_since(api):
    upload(api, "100-aaa", ME, name="First")
    call(api, "PATCH /scans/{id}", ME, "100-aaa", {"name": "Renamed on another device"})
    upload(api, "100-aaa", ME, name="First")  # a retry from a device that still has the first name
    scans = call(api, "GET /scans")[1]["scans"]
    assert len(scans) == 1 and scans[0]["name"] == "Renamed on another device"


def test_old_status_files_with_nan_still_return_valid_json(api):
    upload(api)
    s3 = boto3.client("s3")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/input/scan.mov", Body=b"x")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/status.json", Body=b'{"state": "ready", "dimensions": {"width_m": NaN}}')
    status, body = call(api, "GET /scans/{id}", ME, "100-aaa")
    assert status == 200 and body["dimensions"]["width_m"] is None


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


def test_two_users_racing_for_one_id_cannot_both_win(api):
    # The id is the table key, so the second write for it is refused whoever asks first.
    assert upload(api, "500-race", ME, name="Mine")[0] == 200
    status, body = upload(api, "500-race", YOU, name="Yours")
    assert status == 409 and "videoUrl" not in body and "posesUrl" not in body
    row = api.table.get_item(Key={"scanId": "500-race"})["Item"]
    assert row["ownerSub"] == ME and row["name"] == "Mine"
    assert call(api, "GET /scans", YOU)[1]["scans"] == []


def test_a_row_for_another_user_is_not_changed_by_a_repeat_upload(api):
    upload(api, "600-own", ME, name="Mine")
    upload(api, "600-own", YOU, name="Hijack")
    assert call(api, "GET /scans")[1]["scans"][0]["name"] == "Mine"


def test_bad_duration_is_ignored_not_a_server_error(api):
    for bad in (True, float("inf"), 1e400, -5, "12", 10**12):
        status, _ = upload(api, "700-dur", ME, name="Clip", durationSeconds=bad)
        assert status == 200
    assert call(api, "GET /scans")[1]["scans"][0]["durationSeconds"] is None


def test_preview_links_only_for_scans_with_a_preview_and_only_to_the_owner(api):
    upload(api, "100-aaa", ME, name="With preview")
    upload(api, "200-bbb", ME, name="Without")
    boto3.resource("dynamodb").Table("scans-test").update_item(
        Key={"scanId": "100-aaa"}, UpdateExpression="SET hasPreview = :t", ExpressionAttributeValues={":t": True}
    )
    scans = {scan["id"]: scan for scan in call(api, "GET /scans")[1]["scans"]}
    assert "/scans/100-aaa/output/thumb.jpg" in scans["100-aaa"]["thumbUrl"]
    assert scans["200-bbb"]["thumbUrl"] is None
    assert call(api, "GET /scans", sub=YOU)[1]["scans"] == []

    s3 = boto3.client("s3")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/input/scan.mov", Body=b"x")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/status.json", Body=json.dumps({"state": "ready", "hasPreview": True}).encode())
    body = call(api, "GET /scans/{id}", ME, "100-aaa")[1]
    assert "/scans/100-aaa/output/preview.jpg" in body["previewUrl"]
    assert call(api, "GET /scans/{id}", YOU, "100-aaa")[0] == 404


def test_placement_rate_reaches_the_list_and_a_ready_status(api):
    from decimal import Decimal

    upload(api, "100-aaa", ME)
    boto3.resource("dynamodb").Table("scans-test").update_item(
        Key={"scanId": "100-aaa"}, UpdateExpression="SET registeredRatio = :r", ExpressionAttributeValues={":r": Decimal("0.483")}
    )
    assert call(api, "GET /scans")[1]["scans"][0]["registeredRatio"] == 0.483
    s3 = boto3.client("s3")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/input/scan.mov", Body=b"x")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/status.json", Body=json.dumps({"state": "ready"}).encode())
    assert call(api, "GET /scans/{id}", ME, "100-aaa")[1]["registeredRatio"] == 0.483


def lens_file(scan_id="100-aaa"):
    try:
        body = boto3.client("s3").get_object(Bucket="scans-test", Key=f"scans/{scan_id}/input/lens.json")["Body"]
    except boto3.client("s3").exceptions.NoSuchKey:
        return None
    return json.loads(body.read())


def test_the_lens_report_is_saved_beside_the_video(api):
    lens = {"horizontalFovDegrees": 106.2, "uncorrectedFovDegrees": 108.5, "distortionCorrected": True,
            "lens": "ultraWide", "width": 1920, "height": 1080, "extra": "dropped"}
    assert upload(api, name="Kitchen", lens=lens)[0] == 200
    assert lens_file() == {"format": "splatstudio-lens-v1", "horizontalFovDegrees": 106.2, "uncorrectedFovDegrees": 108.5,
                           "distortionCorrected": True, "lens": "ultraWide", "width": 1920, "height": 1080}


def test_an_unusable_lens_report_is_ignored_not_an_error(api):
    for index, lens in enumerate(("106", {"horizontalFovDegrees": True}, {"horizontalFovDegrees": 400}, {"lens": "ultraWide"})):
        assert upload(api, f"10{index}-aaa", name="Kitchen", lens=lens)[0] == 200
        assert lens_file(f"10{index}-aaa") is None


def test_no_lens_file_for_another_users_scan(api):
    upload(api, "100-aaa", ME)
    assert upload(api, "100-aaa", YOU, name="x", lens={"horizontalFovDegrees": 70})[0] == 409
    assert lens_file() is None


def test_details_of_a_ready_arkit_scan(api):
    upload(api, name="Living room / east")
    s3 = boto3.client("s3")
    for path in ("input/scan.mov", "input/poses.jsonl", "output/scene.ply", "output/preview.jpg", "work/dataset.tar", "output/scene-draft.ply"):
        s3.put_object(Bucket="scans-test", Key=f"scans/100-aaa/{path}", Body=b"xx")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/status.json", Body=json.dumps({"state": "ready", "stages": []}).encode())
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/output/summary.json", Body=b'{"registered_frames": 238, "val_psnr": NaN}')
    status, body = call(api, "GET /scans/{id}/details", ME, "100-aaa")
    assert status == 200
    assert body["scan"]["name"] == "Living room / east"
    assert body["status"]["state"] == "ready" and body["status"]["stages"] == []
    assert body["summary"] == {"registered_frames": 238, "val_psnr": None}
    assert [f["kind"] for f in body["files"]] == ["video", "poses", "splat", "preview"]
    video = body["files"][0]
    assert video["name"] == "scan.mov" and video["bytes"] == 2
    assert "response-content-disposition=attachment" in video["url"]
    assert "Living-room-east-scan.mov" in video["url"]


def test_details_of_a_running_scan_have_no_summary(api):
    upload(api)
    s3 = boto3.client("s3")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/input/scan.mov", Body=b"x")
    s3.put_object(Bucket="scans-test", Key="scans/100-aaa/status.json", Body=json.dumps({"state": "processing", "stage": "colmap"}).encode())
    body = call(api, "GET /scans/{id}/details", ME, "100-aaa")[1]
    assert body["status"]["stage"] == "colmap" and body["summary"] is None
    assert [f["kind"] for f in body["files"]] == ["video"]


def test_details_of_another_users_scan_are_not_found(api):
    upload(api)
    assert call(api, "GET /scans/{id}/details", YOU, "100-aaa")[0] == 404


def test_upload_offers_a_link_for_the_room(api):
    status, body = upload(api)
    assert status == 200 and "/scans/100-aaa/input/room.json" in body["roomUrl"]


def test_details_list_the_room_and_floor_plan_when_present(api):
    upload(api)
    s3 = boto3.client("s3")
    for path in ("input/scan.mov", "input/room.json", "output/floorplan.svg"):
        s3.put_object(Bucket="scans-test", Key=f"scans/100-aaa/{path}", Body=b"x")
    kinds = [f["kind"] for f in call(api, "GET /scans/{id}/details", ME, "100-aaa")[1]["files"]]
    assert kinds == ["video", "room", "floorplan"]
