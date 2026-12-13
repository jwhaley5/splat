import json
import os
import sys
from decimal import Decimal
from pathlib import Path

os.environ.update(AWS_DEFAULT_REGION="us-east-1", AWS_ACCESS_KEY_ID="t", AWS_SECRET_ACCESS_KEY="t")

import boto3
import pytest
from moto import mock_aws

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import migrate_scan_records as migration


def user(sub, google_id, *, verified=True, enabled=True):
    return {
        "Enabled": enabled,
        "Attributes": [
            {"Name": "sub", "Value": sub},
            {"Name": "email_verified", "Value": "true" if verified else "false"},
            {"Name": "identities", "Value": json.dumps([{
                "providerName": "Google", "providerType": "Google", "userId": google_id,
            }])},
        ],
    }


@pytest.fixture
def table():
    with mock_aws():
        boto3.client("dynamodb").create_table(
            TableName="destination",
            BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "scanId", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "scanId", "KeyType": "HASH"}],
        )
        yield boto3.resource("dynamodb").Table("destination")


def test_maps_users_by_google_subject_not_cognito_sub():
    mapping = migration.owner_mapping([user("old", "google-1")], [user("new", "google-1")], {"old"})
    assert mapping == {"old": "new"}


def test_missing_or_unverified_destination_fails_before_migration():
    with pytest.raises(ValueError, match="no verified matching destination"):
        migration.owner_mapping([user("old", "google-1")], [], {"old"})
    with pytest.raises(ValueError, match="verified"):
        migration.owner_mapping([user("old", "google-1")], [user("new", "google-1", verified=False)], {"old"})


def test_duplicate_google_identity_is_rejected():
    with pytest.raises(ValueError, match="Duplicate Google"):
        migration.owner_mapping([user("old", "google-1")], [user("new", "google-1"), user("other", "google-1")], {"old"})


def test_duplicate_cognito_subject_is_rejected():
    with pytest.raises(ValueError, match="Duplicate Cognito"):
        migration.owner_mapping([user("old", "google-1")], [user("new", "google-1"), user("new", "google-2")], {"old"})


def test_dry_run_preserves_every_field_without_writing(table):
    source = [{"scanId": "one", "ownerSub": "old", "name": "Room", "duration": Decimal("1.23"), "details": {"ok": True}}]
    assert migration.migrate(source, table, {"old": "new"}) == 1
    assert table.scan()["Items"] == []
    assert source[0]["ownerSub"] == "old"


def test_apply_is_idempotent_and_preserves_metadata(table):
    source = [{"scanId": "one", "ownerSub": "old", "name": "Room", "duration": Decimal("1.23")}]
    assert migration.migrate(source, table, {"old": "new"}, apply=True) == 1
    assert table.get_item(Key={"scanId": "one"})["Item"] == {**source[0], "ownerSub": "new"}
    assert migration.migrate(source, table, {"old": "new"}, apply=True) == 0
    assert list(migration.scan_items(table)) == [{**source[0], "ownerSub": "new"}]


def test_conflict_aborts_the_entire_preflight(table):
    table.put_item(Item={"scanId": "two", "ownerSub": "other", "name": "Existing"})
    source = [
        {"scanId": "one", "ownerSub": "old", "name": "First"},
        {"scanId": "two", "ownerSub": "old", "name": "Second"},
    ]
    with pytest.raises(ValueError, match="conflicts"):
        migration.migrate(source, table, {"old": "new"}, apply=True)
    assert "Item" not in table.get_item(Key={"scanId": "one"})
    assert table.get_item(Key={"scanId": "two"})["Item"]["ownerSub"] == "other"


def test_unknown_owner_aborts_before_any_write(table):
    source = [{"scanId": "one", "ownerSub": "old"}, {"scanId": "two", "ownerSub": "unknown"}]
    with pytest.raises(ValueError, match="owner mapping"):
        migration.migrate(source, table, {"old": "new"}, apply=True)
    assert table.scan()["Items"] == []
