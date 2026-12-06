#!/usr/bin/env python3
"""Assign scans uploaded before accounts existed to one account, so they show up in that account's library.

Looks in the scans bucket for every scan that has an uploaded video and no owner in the scan table, and (with
--apply) writes a row for it under the chosen user. Safe to run twice: a row is only created when none exists,
so nothing is ever overwritten or taken from another user. Without --apply it only prints what it would do.

    AWS_PROFILE=development python3 splat/auth/claim_scans.py --owner-sub <your Cognito sub>          # look
    AWS_PROFILE=development python3 splat/auth/claim_scans.py --owner-sub <your Cognito sub> --apply  # claim

Your Cognito sub is printed by `python3 splat/auth/try_sign_in.py` ("User id (sub)").
"""

import argparse
import json
import re
import subprocess
from datetime import timezone
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

SCAN_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")


def terraform_output(name: str) -> str:
    here = __file__.rsplit("/", 2)[0]
    return subprocess.check_output(["terraform", "output", "-raw", name], cwd=f"{here}/infra", text=True).strip()


def read_json(s3, bucket: str, key: str):
    try:
        return json.loads(s3.get_object(Bucket=bucket, Key=key)["Body"].read(), parse_float=Decimal)
    except ClientError as error:
        if error.response["Error"]["Code"] in ("NoSuchKey", "404"):
            return None
        raise


def uploaded_scans(s3, bucket: str) -> dict[str, object]:
    """Scan ids that have an uploaded video, with when it was uploaded."""
    found = {}
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix="scans/"):
        for item in page.get("Contents", []):
            parts = item["Key"].split("/")
            if len(parts) == 4 and parts[2] == "input" and parts[3] == "scan.mov" and SCAN_ID.match(parts[1]):
                found[parts[1]] = item["LastModified"]
    return found


def owned(table, scan_id: str) -> bool:
    return bool(table.query(IndexName="by-scan", KeyConditionExpression=Key("scanId").eq(scan_id), Limit=1)["Items"])


def build_item(s3, bucket: str, owner: str, scan_id: str, uploaded) -> dict:
    status = read_json(s3, bucket, f"scans/{scan_id}/status.json") or {}
    summary = read_json(s3, bucket, f"scans/{scan_id}/output/summary.json") or {}
    created = uploaded.astimezone(timezone.utc).isoformat()
    item = {
        "ownerSub": owner,
        "scanId": scan_id,
        "name": f"Scan {uploaded.astimezone(timezone.utc):%Y-%m-%d %H:%M}",
        "createdAt": created,
        "state": status.get("state", "queued"),
        "updatedAt": status.get("updatedAt", created),
    }
    if status.get("stage"):
        item["stage"] = status["stage"]
    if summary.get("duration_seconds") is not None:
        item["durationSeconds"] = Decimal(str(summary["duration_seconds"]))
    if summary.get("dimensions"):
        item["dimensions"] = summary["dimensions"]
    return item


def claim(s3, table, bucket: str, owner: str, apply: bool, skip: frozenset[str] = frozenset()) -> list[str]:
    claimed = []
    for scan_id, uploaded in sorted(uploaded_scans(s3, bucket).items()):
        if scan_id in skip or owned(table, scan_id):
            continue
        item = build_item(s3, bucket, owner, scan_id, uploaded)
        claimed.append(scan_id)
        print(f"{'claim' if apply else 'would claim'}: {scan_id}  {item['name']}  state={item['state']}")
        if apply:
            try:
                table.put_item(Item=item, ConditionExpression="attribute_not_exists(scanId)")
            except ClientError as error:
                if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
                    raise
    return claimed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--owner-sub", required=True)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--skip", action="append", default=[], metavar="SCAN_ID", help="leave this scan alone (repeatable)")
    args = parser.parse_args()
    bucket, table_name = terraform_output("bucket"), terraform_output("scan_table")
    s3 = boto3.client("s3")
    table = boto3.resource("dynamodb").Table(table_name)
    claimed = claim(s3, table, bucket, args.owner_sub, args.apply, frozenset(args.skip))
    print(f"{len(claimed)} scan(s) {'claimed' if args.apply else 'found without an owner (run again with --apply)'}.")


if __name__ == "__main__":
    main()
