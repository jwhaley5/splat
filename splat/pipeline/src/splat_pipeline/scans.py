import logging
import os
from decimal import Decimal

log = logging.getLogger(__name__)


def plain_to_dynamo(value):
    """DynamoDB takes Decimals, not floats, and has no place for NaN or infinity."""
    if isinstance(value, bool) or value is None or isinstance(value, (str, int)):
        return value
    if isinstance(value, float):
        return Decimal(str(value)) if value == value and abs(value) != float("inf") else None
    if isinstance(value, dict):
        return {key: plain_to_dynamo(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [plain_to_dynamo(item) for item in value]
    return str(value)


class ScanRecord:
    """The scan's row in the scan table, which the app lists. Best effort: a table problem never fails a job.

    The job only knows a scan's id, so the first update looks up its owner through the by-scan index.
    """

    def __init__(self, table, scan_id: str):
        self._table = table
        self._scan_id = scan_id
        self._owner: str | None = None
        self._missing = False

    @classmethod
    def from_environment(cls, scan_id: str):
        name = os.environ.get("TABLE_NAME")
        if not name:
            return None
        import boto3

        return cls(boto3.resource("dynamodb").Table(name), scan_id)

    def _find_owner(self) -> str | None:
        if self._owner or self._missing:
            return self._owner
        found = self._table.query(
            IndexName="by-scan",
            KeyConditionExpression="scanId = :s",
            ExpressionAttributeValues={":s": self._scan_id},
            Limit=1,
        ).get("Items", [])
        if not found:
            self._missing = True
            log.warning("No scan table row for %s; the app will not list it.", self._scan_id)
            return None
        self._owner = found[0]["ownerSub"]
        return self._owner

    def update(self, **fields) -> None:
        try:
            owner = self._find_owner()
            if not owner:
                return
            values = {key: plain_to_dynamo(value) for key, value in fields.items() if value is not None}
            names = {f"#f{index}": key for index, key in enumerate(values)}
            self._table.update_item(
                Key={"ownerSub": owner, "scanId": self._scan_id},
                UpdateExpression="SET " + ", ".join(f"#f{index} = :v{index}" for index in range(len(values))),
                ConditionExpression="attribute_exists(scanId)",
                ExpressionAttributeNames=names,
                ExpressionAttributeValues={f":v{index}": value for index, value in enumerate(values.values())},
            )
        except Exception:  # noqa: BLE001 - the table is a summary; never lose a scan over it
            log.exception("Could not update the scan table for %s", self._scan_id)
