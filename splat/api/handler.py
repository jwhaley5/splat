import json
import math
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key
from botocore.config import Config
from botocore.exceptions import ClientError

BUCKET = os.environ["BUCKET"]
TABLE = os.environ["TABLE_NAME"]
URL_SECONDS = 3600
MAX_NAME = 200
MAX_SCANS = 500

s3 = boto3.client(
    "s3",
    region_name=os.environ["AWS_REGION"],
    config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
)
table = boto3.resource("dynamodb", region_name=os.environ["AWS_REGION"]).Table(TABLE)
SCAN_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")


def to_json(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError(f"Not serializable: {type(value)}")


def respond(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(body, default=to_json),
    }


def not_found():
    return respond(404, {"error": "not found"})


def now():
    return datetime.now(timezone.utc).isoformat()


def scan_key(scan_id, name):
    return f"scans/{scan_id}/{name}"


def presign(method, key, **params):
    return s3.generate_presigned_url(
        method, Params={"Bucket": BUCKET, "Key": key, **params}, ExpiresIn=URL_SECONDS
    )


def head(key):
    """The object's metadata, or None when it does not exist."""
    try:
        return s3.head_object(Bucket=BUCKET, Key=key)
    except ClientError as error:
        if error.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
            return None
        raise


def owner_of(event):
    """The signed-in user's id. API Gateway has already checked the token, so this is trusted."""
    claims = event.get("requestContext", {}).get("authorizer", {}).get("jwt", {}).get("claims", {})
    return claims.get("sub")


def body_of(event):
    try:
        body = json.loads(event.get("body") or "{}")
    except ValueError:
        return None
    return body if isinstance(body, dict) else None


def clean_name(value):
    if not isinstance(value, str):
        return None
    name = value.strip()
    return name[:MAX_NAME] if name else None


def get_item(scan_id):
    # A consistent read: ownership decisions must not rest on a copy that has not caught up.
    return table.get_item(Key={"scanId": scan_id}, ConsistentRead=True).get("Item")


def owned_item(owner, scan_id):
    """The scan's row if it belongs to this user, otherwise None, so another user's id looks like no scan."""
    item = get_item(scan_id)
    return item if item and item.get("ownerSub") == owner else None


def clean_duration(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if not math.isfinite(value) or not 0 <= value < 10_000_000:
        return None
    return Decimal(str(value))


LENSES = {"wide", "ultraWide"}


def clean_number(value, low, high):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return value if low <= value <= high else None


def clean_lens(value):
    """The lens the app recorded with, or None when it sent nothing usable.

    Only the field of view is needed; the rest helps tell scans apart when comparing results.
    """
    if not isinstance(value, dict):
        return None
    fov = clean_number(value.get("horizontalFovDegrees"), 20, 150)
    if fov is None:
        return None
    lens = {"format": "splatstudio-lens-v1", "horizontalFovDegrees": fov}
    if value.get("lens") in LENSES:
        lens["lens"] = value["lens"]
    if isinstance(value.get("distortionCorrected"), bool):
        lens["distortionCorrected"] = value["distortionCorrected"]
    uncorrected = clean_number(value.get("uncorrectedFovDegrees"), 20, 150)
    if uncorrected is not None:
        lens["uncorrectedFovDegrees"] = uncorrected
    for side in ("width", "height"):
        size = clean_number(value.get(side), 1, 20_000)
        if isinstance(size, int):
            lens[side] = size
    return lens


def register(owner, scan_id, body):
    """Records the scan as the user's, or returns False when another user already owns the id.

    The id is the table's key, so creating it is one atomic write: of two users racing for an id, one wins.
    Safe to repeat for the same user.
    """
    name = clean_name(body.get("name"))
    created = body.get("createdAt") if isinstance(body.get("createdAt"), str) else None
    duration = clean_duration(body.get("durationSeconds"))
    stamp = now()
    item = {
        "scanId": scan_id,
        "ownerSub": owner,
        "name": name or "Scan",
        "createdAt": (created or stamp)[:40],
        "state": "not_uploaded",
        "updatedAt": stamp,
    }
    if duration is not None:
        item["durationSeconds"] = duration
    try:
        table.put_item(Item=item, ConditionExpression="attribute_not_exists(scanId)")
        return True
    except ClientError as error:
        if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
    # A repeat keeps the name already saved: another device may have renamed the scan since.
    updates, names, values = ["#u = :u"], {"#u": "updatedAt"}, {":u": stamp, ":o": owner}
    if duration is not None:
        updates.append("#d = :d")
        names["#d"], values[":d"] = "durationSeconds", duration
    names["#o"] = "ownerSub"
    try:
        table.update_item(
            Key={"scanId": scan_id},
            UpdateExpression="SET " + ", ".join(updates),
            ConditionExpression="#o = :o",
            ExpressionAttributeNames=names,
            ExpressionAttributeValues=values,
        )
    except ClientError as error:
        if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise
    return True


def upload_urls(owner, scan_id, event):
    body = body_of(event)
    if body is None:
        return respond(400, {"error": "invalid body"})
    if not register(owner, scan_id, body):
        return respond(409, {"error": "scan id is already in use"})
    lens = clean_lens(body.get("lens"))
    if lens is not None:
        # Written before the links go out, so it is in place before the video lands and starts the job.
        s3.put_object(
            Bucket=BUCKET,
            Key=scan_key(scan_id, "input/lens.json"),
            Body=json.dumps(lens).encode(),
            ContentType="application/json",
        )
    return respond(
        200,
        {
            "videoUrl": presign("put_object", scan_key(scan_id, "input/scan.mov")),
            "posesUrl": presign("put_object", scan_key(scan_id, "input/poses.jsonl")),
            # RoomPlan's room (walls, doors, furniture) for ARKit scans with the floor plan on. Uploaded before the video,
            # which starts the job, like the poses.
            "roomUrl": presign("put_object", scan_key(scan_id, "input/room.json")),
            "expiresIn": URL_SECONDS,
        },
    )


def summary(item):
    return {
        "id": item["scanId"],
        "name": item.get("name"),
        "createdAt": item.get("createdAt"),
        "durationSeconds": item.get("durationSeconds"),
        "state": item.get("state", "not_uploaded"),
        "stage": item.get("stage"),
        "updatedAt": item.get("updatedAt"),
        "dimensions": item.get("dimensions"),
        # Share of the recording's frames COLMAP could place; low means part of the space is missing from the splat.
        "registeredRatio": item.get("registeredRatio"),
        # Signing is local (no request to S3), so a link per listed scan costs nothing.
        "thumbUrl": presign("get_object", scan_key(item["scanId"], "output/thumb.jpg")) if item.get("hasPreview") else None,
    }


def list_scans(owner):
    items, start = [], None
    while len(items) < MAX_SCANS:
        args = {"IndexName": "by-owner", "KeyConditionExpression": Key("ownerSub").eq(owner)}
        if start:
            args["ExclusiveStartKey"] = start
        page = table.query(**args)
        items += page.get("Items", [])
        start = page.get("LastEvaluatedKey")
        if not start:
            break
    items.sort(key=lambda item: item.get("createdAt") or "", reverse=True)
    return respond(200, {"scans": [summary(item) for item in items[:MAX_SCANS]]})


def build_status(item, scan_id):
    """status.json with the links the phone needs, as GET /scans/{id} returns it."""
    video = head(scan_key(scan_id, "input/scan.mov"))
    result = read_json(scan_key(scan_id, "status.json"))
    if result is None:
        result = {"state": "queued" if video else "not_uploaded"}
    if video:
        result["uploadedAt"] = video["LastModified"].isoformat()
    if result.get("state") == "processing" and result.get("draftStep"):
        result["draftUrl"] = presign("get_object", scan_key(scan_id, "output/scene-draft.ply"))
    if result.get("state") == "ready":
        result["splatUrl"] = presign("get_object", scan_key(scan_id, "output/scene.ply"))
        if item.get("registeredRatio") is not None:
            result["registeredRatio"] = item["registeredRatio"]
        if result.get("hasPreview"):
            result["previewUrl"] = presign("get_object", scan_key(scan_id, "output/preview.jpg"))
    return result


def read_json(key):
    """A JSON file the job wrote, or None when it does not exist. Old files may hold NaN, which becomes null."""
    try:
        body = s3.get_object(Bucket=BUCKET, Key=key)["Body"]
    except ClientError as error:
        if error.response["Error"]["Code"] != "NoSuchKey":
            raise
        return None
    return json.loads(body.read(), parse_constant=lambda _: None)


def status(owner, scan_id):
    item = owned_item(owner, scan_id)
    if not item:
        return not_found()
    return respond(200, build_status(item, scan_id))


# What a scan offers for download, in the order the page lists them. Work files and draft splats are left out.
DOWNLOADS = [
    ("video", "input/scan.mov"),
    ("poses", "input/poses.jsonl"),
    ("lens", "input/lens.json"),
    ("room", "input/room.json"),
    ("floorplan", "output/floorplan.svg"),
    ("splat", "output/scene.ply"),
    ("preview", "output/preview.jpg"),
]


def file_label(name, scan_id):
    """The scan's name reduced to characters every file system accepts, for saved file names."""
    label = re.sub(r"[^A-Za-z0-9._-]+", "-", name or "").strip("-.")[:80]
    return label or scan_id


def downloads(item, scan_id):
    label = file_label(item.get("name"), scan_id)
    with ThreadPoolExecutor(max_workers=len(DOWNLOADS)) as pool:
        heads = list(pool.map(lambda entry: head(scan_key(scan_id, entry[1])), DOWNLOADS))
    files = []
    for (kind, path), meta in zip(DOWNLOADS, heads):
        if not meta:
            continue
        name = path.rsplit("/", 1)[1]
        key = scan_key(scan_id, path)
        files.append(
            {
                "kind": kind,
                "name": name,
                "bytes": meta["ContentLength"],
                "updatedAt": meta["LastModified"].isoformat(),
                # Saves under a readable name instead of playing a large video in the tab.
                "url": presign("get_object", key, ResponseContentDisposition=f'attachment; filename="{label}-{name}"'),
            }
        )
    return files


def details(owner, scan_id):
    item = owned_item(owner, scan_id)
    if not item:
        return not_found()
    return respond(
        200,
        {
            "scan": summary(item),
            "status": build_status(item, scan_id),
            "summary": read_json(scan_key(scan_id, "output/summary.json")),
            "files": downloads(item, scan_id),
        },
    )


def rename(owner, scan_id, event):
    body = body_of(event)
    name = clean_name((body or {}).get("name"))
    if not name:
        return respond(400, {"error": "a name is required"})
    try:
        table.update_item(
            Key={"scanId": scan_id},
            UpdateExpression="SET #n = :n, #u = :u",
            ConditionExpression="#o = :o",
            ExpressionAttributeNames={"#n": "name", "#u": "updatedAt", "#o": "ownerSub"},
            ExpressionAttributeValues={":n": name, ":u": now(), ":o": owner},
        )
    except ClientError as error:
        if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return not_found()
        raise
    return respond(200, {"id": scan_id, "name": name})


def handler(event, _context):
    owner = owner_of(event)
    if not owner:
        return respond(401, {"error": "unauthorized"})
    route = event.get("routeKey")
    if route == "GET /scans":
        return list_scans(owner)
    scan_id = (event.get("pathParameters") or {}).get("id", "")
    if not SCAN_ID.match(scan_id):
        return respond(400, {"error": "invalid scan id"})
    if route == "POST /scans/{id}/upload":
        return upload_urls(owner, scan_id, event)
    if route == "GET /scans/{id}":
        return status(owner, scan_id)
    if route == "GET /scans/{id}/details":
        return details(owner, scan_id)
    if route == "PATCH /scans/{id}":
        return rename(owner, scan_id, event)
    return not_found()
