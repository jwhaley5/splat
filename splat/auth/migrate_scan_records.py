#!/usr/bin/env python3
"""Copy scan records between accounts after matching verified Google identities.

The default is a dry run. With --apply, existing destination rows are never
overwritten, and every source owner must match a verified Google identity in
both pools before any write. Run a final comparison at cutover because new
scans or changes can arrive in the source after the initial snapshot.
"""

import argparse
import json
import sys

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError


def google_subject(user):
    """Return a verified Google subject and Cognito sub, or None for other users."""
    attrs = {item["Name"]: item["Value"] for item in user.get("Attributes", [])}
    if "identities" not in attrs:
        return None
    try:
        identities = json.loads(attrs["identities"])
    except (TypeError, ValueError) as error:
        raise ValueError("Invalid Cognito identity data") from error
    if not isinstance(identities, list):
        raise ValueError("Invalid Cognito identity data")
    google = [
        identity.get("userId")
        for identity in identities
        if isinstance(identity, dict)
        and identity.get("providerName") == "Google"
        and identity.get("providerType") == "Google"
    ]
    if not google:
        return None
    if len(google) != 1 or not isinstance(google[0], str) or not google[0]:
        raise ValueError("Ambiguous Google identity")
    if attrs.get("email_verified") != "true" or not attrs.get("sub") or not user.get("Enabled"):
        raise ValueError("Google user is disabled or lacks a verified email or Cognito sub")
    return google[0], attrs["sub"]


def owner_mapping(source_users, destination_users, required_owners):
    """Match owners by Google subject, never by email or display name."""
    def index(users):
        result = {}
        for user in users:
            identity = google_subject(user)
            if identity is None:
                continue
            google_id, sub = identity
            if google_id in result:
                raise ValueError("Duplicate Google identity in a Cognito pool")
            if sub in result.values():
                raise ValueError("Duplicate Cognito sub in a pool")
            result[google_id] = sub
        return result

    source, destination = index(source_users), index(destination_users)
    mapping = {}
    for google_id, old_sub in source.items():
        if old_sub in mapping:
            raise ValueError("Ambiguous source owner")
        if google_id in destination:
            mapping[old_sub] = destination[google_id]
    missing = required_owners - mapping.keys()
    if missing:
        raise ValueError(f"{len(missing)} source owner(s) have no verified matching destination identity")
    return mapping


def list_users(client, pool_id):
    for page in client.get_paginator("list_users").paginate(UserPoolId=pool_id):
        yield from page.get("Users", [])


def scan_items(table):
    paginator = table.meta.client.get_paginator("scan")
    for page in paginator.paginate(TableName=table.name, ConsistentRead=True):
        yield from page.get("Items", [])


def migrate(source_items, destination, mapping, apply=False):
    """Preflight the complete snapshot, then create missing rows conditionally."""
    prepared = []
    for item in source_items:
        scan_id, old_owner = item.get("scanId"), item.get("ownerSub")
        if not isinstance(scan_id, str) or not scan_id or not isinstance(old_owner, str) or old_owner not in mapping:
            raise ValueError("A scan is missing its id or verified owner mapping")
        copied = {**item, "ownerSub": mapping[old_owner]}
        existing = destination.get_item(Key={"scanId": scan_id}, ConsistentRead=True).get("Item")
        if existing is not None and existing != copied:
            raise ValueError(f"Destination scan conflicts with source: {scan_id}")
        if existing is None:
            prepared.append(copied)
    if apply:
        for item in prepared:
            # Fail on concurrent creation; never replace an existing scan.
            destination.put_item(Item=item, ConditionExpression=Attr("scanId").not_exists())
    return len(prepared)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-profile", required=True)
    parser.add_argument("--destination-profile", required=True)
    parser.add_argument("--source-account", required=True)
    parser.add_argument("--destination-account", required=True)
    parser.add_argument("--source-pool", required=True)
    parser.add_argument("--destination-pool", required=True)
    parser.add_argument("--table", default="splat-studio-scans")
    parser.add_argument("--region", default="us-east-1")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    try:
        source = boto3.Session(profile_name=args.source_profile, region_name=args.region)
        destination = boto3.Session(profile_name=args.destination_profile, region_name=args.region)
        if source.client("sts").get_caller_identity()["Account"] != args.source_account:
            raise ValueError("Source profile is in the wrong AWS account")
        if destination.client("sts").get_caller_identity()["Account"] != args.destination_account:
            raise ValueError("Destination profile is in the wrong AWS account")
        if args.source_account == args.destination_account:
            raise ValueError("Source and destination accounts must differ")
        items = list(scan_items(source.resource("dynamodb").Table(args.table)))
        owners = {item.get("ownerSub") for item in items}
        if any(not isinstance(owner, str) or not owner for owner in owners):
            raise ValueError("A source scan has no owner")
        mapping = owner_mapping(
            list(list_users(source.client("cognito-idp"), args.source_pool)),
            list(list_users(destination.client("cognito-idp"), args.destination_pool)),
            owners,
        )
        count = migrate(items, destination.resource("dynamodb").Table(args.table), mapping, args.apply)
        print(f"{count} scan record(s) {'copied' if args.apply else 'ready to copy'}; {len(items)} source record(s) checked.")
        return 0
    except (ValueError, ClientError) as error:
        print(f"Migration stopped: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
