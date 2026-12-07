import json
import math
from datetime import datetime, timezone


def json_safe(value):
    """Replaces NaN and infinity, which JSON cannot carry and the app's parser rejects, with null."""
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {key: json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_safe(item) for item in value]
    return value


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Status:
    """Writes the status.json the app polls, including when each stage started and ended.

    Every update replaces the whole file, so the app can read the full history at any time.
    """

    def __init__(self, s3, bucket: str, prefix: str, record=None):
        self._s3 = s3
        self._record = record
        self._recorded: tuple[str, str] | None = None
        self._record_extra: dict = {}
        self._bucket = bucket
        self._key = f"{prefix}/status.json"
        self._job_started_at = _now()
        self._stages: list[dict] = []
        self._extra: dict = {}

    def set(self, **fields) -> None:
        """Fields kept in every later update, such as the step a draft splat came from."""
        self._extra.update(fields)

    def record_fields(self, **fields) -> None:
        """Fields for the scan table only, sent with the next state change (for example quality figures)."""
        self._record_extra.update(fields)

    def _close_open_stage(self, at: str, failed: bool = False) -> None:
        if self._stages and self._stages[-1]["endedAt"] is None:
            self._stages[-1]["endedAt"] = at
            if failed:
                self._stages[-1]["failed"] = True

    def update(self, state: str, stage: str, message: str = "", **extra) -> None:
        at = _now()
        if state == "processing":
            if not self._stages or self._stages[-1]["stage"] != stage:
                self._close_open_stage(at)
                self._stages.append({"stage": stage, "startedAt": at, "endedAt": None})
        else:
            self._close_open_stage(at, failed=state == "failed")
        body = {
            "state": state,
            "stage": stage,
            "message": message,
            "updatedAt": at,
            "jobStartedAt": self._job_started_at,
            "stages": self._stages,
            **self._extra,
            **extra,
        }
        self._s3.put_object(
            Bucket=self._bucket,
            Key=self._key,
            Body=json.dumps(json_safe(body), allow_nan=False).encode(),
            ContentType="application/json",
        )
        if self._record is not None and self._recorded != (state, stage):
            self._recorded = (state, stage)
            self._record.update(
                state=state,
                stage=stage,
                message=message,
                updatedAt=at,
                **{key: extra[key] for key in ("dimensions", "hasPreview") if key in extra},
                **self._record_extra,
            )
