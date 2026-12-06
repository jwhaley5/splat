import json
from datetime import datetime, timezone


class Status:
    """Writes the status.json the app polls. Every update replaces the whole file."""

    def __init__(self, s3, bucket: str, prefix: str):
        self._s3 = s3
        self._bucket = bucket
        self._key = f"{prefix}/status.json"

    def update(self, state: str, stage: str, message: str = "", **extra) -> None:
        body = {
            "state": state,
            "stage": stage,
            "message": message,
            "updatedAt": datetime.now(timezone.utc).isoformat(),
            **extra,
        }
        self._s3.put_object(
            Bucket=self._bucket,
            Key=self._key,
            Body=json.dumps(body).encode(),
            ContentType="application/json",
        )
