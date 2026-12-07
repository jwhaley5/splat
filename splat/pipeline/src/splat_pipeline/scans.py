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

    The row is keyed by the scan's id, so the job needs nothing but the id. A scan with no row (it was never
    registered through the API) is logged and skipped.
    """

    def __init__(self, table, scan_id: str):
        self._table = table
        self._scan_id = scan_id

    @classmethod
    def from_environment(cls, scan_id: str):
        name = os.environ.get("TABLE_NAME")
        if not name:
            return None
        import boto3

        return cls(boto3.resource("dynamodb").Table(name), scan_id)

    def update(self, **fields) -> None:
        values = {key: plain_to_dynamo(value) for key, value in fields.items() if value is not None}
        if not values:
            return
        names = {f"#f{index}": key for index, key in enumerate(values)}
        try:
            self._table.update_item(
                Key={"scanId": self._scan_id},
                UpdateExpression="SET " + ", ".join(f"#f{index} = :v{index}" for index in range(len(values))),
                ConditionExpression="attribute_exists(scanId)",
                ExpressionAttributeNames=names,
                ExpressionAttributeValues={f":v{index}": value for index, value in enumerate(values.values())},
            )
        except Exception as error:  # noqa: BLE001 - the table is a summary; never lose a scan over it
            if getattr(error, "response", {}).get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                log.warning("No scan table row for %s; the app will not list it.", self._scan_id)
            else:
                log.exception("Could not update the scan table for %s", self._scan_id)
