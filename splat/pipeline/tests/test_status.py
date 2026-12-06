import json

from splat_pipeline.status import Status


class FakeS3:
    def __init__(self):
        self.bodies = []

    def put_object(self, Bucket, Key, Body, ContentType):
        self.bodies.append(json.loads(Body))


def test_records_when_each_stage_starts_and_ends():
    s3 = FakeS3()
    status = Status(s3, "bucket", "scans/abc")
    status.update("processing", "download", "Downloading")
    status.update("processing", "frames", "Frames")
    status.update("processing", "frames", "Still frames")
    status.update("ready", "done", "Done")

    stages = s3.bodies[-1]["stages"]
    assert [stage["stage"] for stage in stages] == ["download", "frames"]
    assert all(stage["endedAt"] is not None for stage in stages)
    assert s3.bodies[-1]["state"] == "ready"
    assert "jobStartedAt" in s3.bodies[-1]


def test_marks_the_running_stage_as_failed():
    s3 = FakeS3()
    status = Status(s3, "bucket", "scans/abc")
    status.update("processing", "colmap", "Working")
    status.update("failed", "failed", "Not enough overlap")

    last = s3.bodies[-1]["stages"][-1]
    assert last["stage"] == "colmap"
    assert last["failed"] is True
    assert last["endedAt"] is not None


def test_extra_fields_stay_in_every_later_update():
    s3 = FakeS3()
    status = Status(s3, "bucket", "scans/abc")
    status.update("processing", "train", "Training")
    status.set(draftStep=3000)
    status.update("processing", "train", "Still training")
    assert s3.bodies[-1]["draftStep"] == 3000
    status.set(draftStep=None)
    status.update("ready", "done", "Done")
    assert s3.bodies[-1]["draftStep"] is None
