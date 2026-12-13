# The existing development bucket keeps its original settings. New account-regional
# scan buckets use the following controls before historical objects are copied.
locals {
  scan_access_log_group_name = "/aws/vendedlogs/s3/${local.bucket_name}/S3_SERVER_ACCESS_LOGS"
  scan_access_log_group_arn  = "arn:aws:logs:${var.region}:${data.aws_caller_identity.current.account_id}:log-group:${local.scan_access_log_group_name}"
}

resource "aws_s3_bucket_versioning" "scans" {
  count  = var.scan_bucket_account_regional ? 1 : 0
  bucket = aws_s3_bucket.scans.id
  versioning_configuration {
    status = "Enabled"
  }
}

data "aws_iam_policy_document" "scan_access_logs_key" {
  count = var.scan_bucket_account_regional ? 1 : 0
  statement {
    sid       = "EnableAccountIAM"
    actions   = ["kms:*"]
    resources = ["*"]
    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"]
    }
  }
  statement {
    sid = "AllowCloudWatchLogs"
    actions = [
      "kms:Encrypt*", "kms:Decrypt*", "kms:ReEncrypt*",
      "kms:GenerateDataKey*", "kms:Describe*",
    ]
    resources = ["*"]
    principals {
      type        = "Service"
      identifiers = ["logs.${var.region}.amazonaws.com"]
    }
    condition {
      test     = "ArnEquals"
      variable = "kms:EncryptionContext:aws:logs:arn"
      values   = [local.scan_access_log_group_arn]
    }
  }
}

resource "aws_kms_key" "scan_access_logs" {
  count                   = var.scan_bucket_account_regional ? 1 : 0
  description             = "Splat Studio scan bucket access logs"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  policy                  = data.aws_iam_policy_document.scan_access_logs_key[0].json
}

resource "aws_cloudwatch_log_group" "scan_access" {
  count             = var.scan_bucket_account_regional ? 1 : 0
  name              = local.scan_access_log_group_name
  retention_in_days = 30
  kms_key_id        = aws_kms_key.scan_access_logs[0].arn
}

resource "aws_cloudwatch_log_delivery_source" "scan_access" {
  count        = var.scan_bucket_account_regional ? 1 : 0
  name         = "${var.prefix}-scan-s3-source"
  log_type     = "S3_SERVER_ACCESS_LOGS"
  resource_arn = aws_s3_bucket.scans.arn
  depends_on = [
    aws_s3_bucket_versioning.scans,
    aws_s3_bucket_server_side_encryption_configuration.scans,
  ]
}

resource "aws_cloudwatch_log_delivery_destination" "scan_access" {
  count = var.scan_bucket_account_regional ? 1 : 0
  name  = "${var.prefix}-scan-s3-destination"
  delivery_destination_configuration {
    destination_resource_arn = aws_cloudwatch_log_group.scan_access[0].arn
  }
}

resource "aws_cloudwatch_log_delivery" "scan_access" {
  count                    = var.scan_bucket_account_regional ? 1 : 0
  delivery_source_name     = aws_cloudwatch_log_delivery_source.scan_access[0].name
  delivery_destination_arn = aws_cloudwatch_log_delivery_destination.scan_access[0].arn
}

data "aws_iam_policy_document" "scan_bucket" {
  count = var.scan_bucket_account_regional ? 1 : 0
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.scans.arn, "${aws_s3_bucket.scans.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
  dynamic "statement" {
    for_each = var.migration_source_principal_arn == null ? [] : [var.migration_source_principal_arn]
    content {
      sid       = "AllowTemporaryMigrationWrite"
      actions   = ["s3:PutObject"]
      resources = ["${aws_s3_bucket.scans.arn}/*"]
      principals {
        type        = "AWS"
        identifiers = [statement.value]
      }
    }
  }
}

resource "aws_s3_bucket_policy" "scans" {
  count      = var.scan_bucket_account_regional ? 1 : 0
  bucket     = aws_s3_bucket.scans.id
  policy     = data.aws_iam_policy_document.scan_bucket[0].json
  depends_on = [aws_cloudwatch_log_delivery.scan_access]
}

resource "aws_s3_bucket_abac" "scans" {
  count  = var.scan_bucket_account_regional ? 1 : 0
  bucket = aws_s3_bucket.scans.id
  abac_status {
    status = "Enabled"
  }
  depends_on = [aws_s3_bucket_policy.scans]
}
