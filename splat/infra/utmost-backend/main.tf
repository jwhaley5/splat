terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "= 6.75.0"
    }
  }
}

variable "account_id" {
  description = "Account where the Terraform state bucket is managed."
  type        = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "account_id must be a 12-digit AWS account ID."
  }
}

variable "region" {
  type    = string
  default = "us-east-1"
}

provider "aws" {
  region              = var.region
  allowed_account_ids = [var.account_id]
  default_tags {
    tags = { Project = "splat-studio", ManagedBy = "terraform" }
  }
}

locals {
  account_id     = var.account_id
  region         = var.region
  bucket_name    = "splat-studio-tfstate-${local.account_id}-${local.region}-an"
  log_group_name = "/aws/vendedlogs/s3/${local.bucket_name}/S3_SERVER_ACCESS_LOGS"
  log_group_arn  = "arn:aws:logs:${local.region}:${local.account_id}:log-group:${local.log_group_name}"
}

resource "aws_s3_bucket" "state" {
  bucket           = local.bucket_name
  bucket_namespace = "account-regional"
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    bucket_key_enabled       = true
    blocked_encryption_types = ["SSE-C"]
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
  depends_on = [aws_s3_bucket_versioning.state]
}

resource "aws_s3_bucket_abac" "state" {
  bucket = aws_s3_bucket.state.id
  abac_status {
    status = "Enabled"
  }
  depends_on = [aws_s3_bucket_policy.state]
}

data "aws_iam_policy_document" "state" {
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.state.arn, "${aws_s3_bucket.state.arn}/*"]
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
}

resource "aws_s3_bucket_policy" "state" {
  bucket     = aws_s3_bucket.state.id
  policy     = data.aws_iam_policy_document.state.json
  depends_on = [aws_cloudwatch_log_delivery.state_access]
}

data "aws_iam_policy_document" "logs_key" {
  statement {
    sid       = "EnableAccountIAM"
    actions   = ["kms:*"]
    resources = ["*"]
    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${local.account_id}:root"]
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
      identifiers = ["logs.${local.region}.amazonaws.com"]
    }
    condition {
      test     = "ArnEquals"
      variable = "kms:EncryptionContext:aws:logs:arn"
      values   = [local.log_group_arn]
    }
  }
}

resource "aws_kms_key" "logs" {
  description             = "Splat Studio Terraform state bucket access logs"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  policy                  = data.aws_iam_policy_document.logs_key.json
}

resource "aws_cloudwatch_log_group" "state_access" {
  name              = local.log_group_name
  retention_in_days = 30
  kms_key_id        = aws_kms_key.logs.arn
}

resource "aws_cloudwatch_log_delivery_source" "state_access" {
  name         = "splat-studio-tfstate-s3-source"
  log_type     = "S3_SERVER_ACCESS_LOGS"
  resource_arn = aws_s3_bucket.state.arn
  depends_on = [
    aws_s3_bucket_versioning.state,
    aws_s3_bucket_server_side_encryption_configuration.state,
  ]
}

resource "aws_cloudwatch_log_delivery_destination" "state_access" {
  name = "splat-studio-tfstate-s3-destination"
  delivery_destination_configuration {
    destination_resource_arn = aws_cloudwatch_log_group.state_access.arn
  }
}

resource "aws_cloudwatch_log_delivery" "state_access" {
  delivery_source_name     = aws_cloudwatch_log_delivery_source.state_access.name
  delivery_destination_arn = aws_cloudwatch_log_delivery_destination.state_access.arn
}

output "state_bucket" {
  value = aws_s3_bucket.state.id
}
