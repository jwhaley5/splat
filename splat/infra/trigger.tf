resource "aws_cloudwatch_event_rule" "scan_uploaded" {
  name        = "${var.prefix}-scan-uploaded"
  description = "A scan video finished uploading"
  state       = var.scan_upload_trigger_enabled ? "ENABLED" : "DISABLED"
  event_pattern = jsonencode({
    source        = ["aws.s3"]
    "detail-type" = ["Object Created"]
    detail = {
      bucket = { name = [aws_s3_bucket.scans.id] }
      object = { key = [{ suffix = "/input/scan.mov" }] }
    }
  })
}

data "aws_iam_policy_document" "events_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["events.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "events_submit" {
  name               = "${var.prefix}-events-submit-job"
  assume_role_policy = data.aws_iam_policy_document.events_assume.json
}

data "aws_iam_policy_document" "events_submit" {
  statement {
    actions = ["batch:SubmitJob"]
    resources = [
      aws_batch_job_queue.pipeline.arn,
      "arn:aws:batch:${var.region}:${data.aws_caller_identity.current.account_id}:job-definition/${aws_batch_job_definition.pipeline.name}",
      "arn:aws:batch:${var.region}:${data.aws_caller_identity.current.account_id}:job-definition/${aws_batch_job_definition.pipeline.name}:*",
    ]
  }
}

resource "aws_iam_role_policy" "events_submit" {
  name   = "submit-job"
  role   = aws_iam_role.events_submit.id
  policy = data.aws_iam_policy_document.events_submit.json
}

resource "aws_sqs_queue" "trigger_dlq" {
  name                      = "${var.prefix}-trigger-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}

resource "aws_cloudwatch_event_target" "submit_job" {
  rule     = aws_cloudwatch_event_rule.scan_uploaded.name
  arn      = aws_batch_job_queue.pipeline.arn
  role_arn = aws_iam_role.events_submit.arn

  batch_target {
    job_definition = aws_batch_job_definition.pipeline.arn
    job_name       = "scan"
  }

  input_transformer {
    input_paths = {
      bucket = "$.detail.bucket.name"
      key    = "$.detail.object.key"
    }
    input_template = "{\"Parameters\": {\"bucket\": <bucket>, \"key\": <key>}}"
  }

  retry_policy {
    maximum_retry_attempts       = 3
    maximum_event_age_in_seconds = 3600
  }

  dead_letter_config {
    arn = aws_sqs_queue.trigger_dlq.arn
  }
}

data "aws_iam_policy_document" "trigger_dlq" {
  statement {
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.trigger_dlq.arn]
    principals {
      type        = "Service"
      identifiers = ["events.amazonaws.com"]
    }
    condition {
      test     = "ArnEquals"
      variable = "aws:SourceArn"
      values   = [aws_cloudwatch_event_rule.scan_uploaded.arn]
    }
  }
}

resource "aws_sqs_queue_policy" "trigger_dlq" {
  queue_url = aws_sqs_queue.trigger_dlq.id
  policy    = data.aws_iam_policy_document.trigger_dlq.json
}
