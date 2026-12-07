import json
from decimal import Decimal

from splat_pipeline.scans import ScanRecord, plain_to_dynamo
from splat_pipeline.status import Status


class ConditionFailed(Exception):
    response = {"Error": {"Code": "ConditionalCheckFailedException"}}


class FakeTable:
    def __init__(self, has_row=True, fail=False):
        self.has_row = has_row
        self.fail = fail
        self.updates = []

    def update_item(self, **kwargs):
        if self.fail:
            raise RuntimeError("table down")
        if not self.has_row:
            raise ConditionFailed()
        names, values = kwargs["ExpressionAttributeNames"], kwargs["ExpressionAttributeValues"]
        self.updates.append(
            (kwargs["Key"], {names[f"#f{i}"]: values[f":v{i}"] for i in range(len(names))})
        )


class FakeS3:
    def __init__(self):
        self.bodies = []

    def put_object(self, Bucket, Key, Body, ContentType):
        self.bodies.append(json.loads(Body))


def test_floats_become_decimals_and_nan_is_dropped():
    result = plain_to_dynamo({"a": 1.5, "b": [2.25, {"c": float("nan")}], "d": True, "e": None, "f": 3})
    assert result == {"a": Decimal("1.5"), "b": [Decimal("2.25"), {"c": None}], "d": True, "e": None, "f": 3}


def test_a_state_change_updates_the_scans_row():
    table = FakeTable()
    status = Status(FakeS3(), "bucket", "scans/abc", ScanRecord(table, "abc"))
    status.update("processing", "colmap", "Working")
    key, fields = table.updates[-1]
    assert key == {"scanId": "abc"}
    assert fields["state"] == "processing" and fields["stage"] == "colmap"


def test_progress_messages_in_the_same_stage_do_not_write_again():
    table = FakeTable()
    status = Status(FakeS3(), "bucket", "scans/abc", ScanRecord(table, "abc"))
    status.update("processing", "train", "step 1")
    status.update("processing", "train", "step 2")
    status.update("processing", "train", "step 3")
    assert len(table.updates) == 1


def test_ready_carries_dimensions_and_quality_figures():
    table = FakeTable()
    status = Status(FakeS3(), "bucket", "scans/abc", ScanRecord(table, "abc"))
    status.record_fields(valPsnr=24.5, gaussians=500000)
    status.update("ready", "done", "Done", dimensions={"metric": True, "width_m": 5.1})
    fields = table.updates[-1][1]
    assert fields["valPsnr"] == Decimal("24.5") and fields["gaussians"] == 500000
    assert fields["dimensions"] == {"metric": True, "width_m": Decimal("5.1")}


def test_a_scan_with_no_row_still_finishes_and_writes_its_status_file():
    table = FakeTable(has_row=False)
    s3 = FakeS3()
    status = Status(s3, "bucket", "scans/abc", ScanRecord(table, "abc"))
    status.update("processing", "frames", "Working")
    status.update("ready", "done", "Done")
    assert table.updates == [] and s3.bodies[-1]["state"] == "ready"


def test_a_failing_table_never_fails_the_job():
    s3 = FakeS3()
    status = Status(s3, "bucket", "scans/abc", ScanRecord(FakeTable(fail=True), "abc"))
    status.update("processing", "frames", "Working")
    status.update("ready", "done", "Done")
    assert s3.bodies[-1]["state"] == "ready"


def test_no_table_configured_means_no_record():
    assert ScanRecord.from_environment("abc") is None


def test_nan_and_infinity_never_reach_the_status_file():
    s3 = FakeS3()
    status = Status(s3, "bucket", "scans/abc")
    status.update("ready", "done", "Done", dimensions={"metric": True, "width_m": float("nan"), "depth_m": float("inf"), "height_m": 2.5})
    assert s3.bodies[-1]["dimensions"] == {"metric": True, "width_m": None, "depth_m": None, "height_m": 2.5}
