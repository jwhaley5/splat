import hmac
import json
import os
import re

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

BUCKET = os.environ["BUCKET"]
SECRET_ARN = os.environ["API_KEY_SECRET_ARN"]
URL_SECONDS = 3600

s3 = boto3.client(
    "s3",
    region_name=os.environ["AWS_REGION"],
    config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
)
secrets = boto3.client("secretsmanager")
SCAN_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")
_api_key = None


def api_key():
    global _api_key
    if _api_key is None:
        _api_key = secrets.get_secret_value(SecretId=SECRET_ARN)["SecretString"]
    return _api_key


def respond(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(body),
    }


def scan_key(scan_id, name):
    return f"scans/{scan_id}/{name}"


def presign(method, key):
    return s3.generate_presigned_url(
        method, Params={"Bucket": BUCKET, "Key": key}, ExpiresIn=URL_SECONDS
    )


def head(key):
    """The object's metadata, or None when it does not exist."""
    try:
        return s3.head_object(Bucket=BUCKET, Key=key)
    except ClientError as error:
        if error.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
            return None
        raise


def upload_urls(scan_id):
    return respond(
        200,
        {
            "videoUrl": presign("put_object", scan_key(scan_id, "input/scan.mov")),
            "posesUrl": presign("put_object", scan_key(scan_id, "input/poses.jsonl")),
            "expiresIn": URL_SECONDS,
        },
    )


def status(scan_id):
    video = head(scan_key(scan_id, "input/scan.mov"))
    try:
        body = s3.get_object(Bucket=BUCKET, Key=scan_key(scan_id, "status.json"))["Body"]
        result = json.loads(body.read())
    except ClientError as error:
        if error.response["Error"]["Code"] != "NoSuchKey":
            raise
        result = {"state": "queued" if video else "not_uploaded"}
    if video:
        result["uploadedAt"] = video["LastModified"].isoformat()
    if result.get("state") == "processing" and result.get("draftStep"):
        result["draftUrl"] = presign("get_object", scan_key(scan_id, "output/scene-draft.ply"))
    if result.get("state") == "ready":
        result["splatUrl"] = presign("get_object", scan_key(scan_id, "output/scene.ply"))
    return respond(200, result)


def handler(event, _context):
    supplied = (event.get("headers") or {}).get("x-api-key", "")
    if not hmac.compare_digest(supplied.encode(), api_key().encode()):
        return respond(401, {"error": "unauthorized"})
    scan_id = (event.get("pathParameters") or {}).get("id", "")
    if not SCAN_ID.match(scan_id):
        return respond(400, {"error": "invalid scan id"})
    route = event.get("routeKey")
    if route == "POST /scans/{id}/upload":
        return upload_urls(scan_id)
    if route == "GET /scans/{id}":
        return status(scan_id)
    return respond(404, {"error": "not found"})
