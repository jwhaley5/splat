locals {
  bucket_name = "${var.prefix}-${data.aws_caller_identity.current.account_id}-${var.region}${var.scan_bucket_account_regional ? "-an" : ""}"
}

resource "aws_s3_bucket" "scans" {
  bucket           = local.bucket_name
  bucket_namespace = var.scan_bucket_account_regional ? "account-regional" : null
}

moved {
  from = aws_s3_bucket_public_access_block.scans
  to   = aws_s3_bucket_public_access_block.scans[0]
}

resource "aws_s3_bucket_public_access_block" "scans" {
  # New account-regional buckets already block public access by default.
  count                   = var.scan_bucket_account_regional ? 0 : 1
  bucket                  = aws_s3_bucket.scans.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "scans" {
  bucket = aws_s3_bucket.scans.id
  rule {
    bucket_key_enabled       = var.scan_bucket_account_regional ? true : null
    blocked_encryption_types = var.scan_bucket_account_regional ? ["SSE-C"] : null
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
  depends_on = [aws_s3_bucket_versioning.scans]
}

resource "aws_s3_bucket_lifecycle_configuration" "scans" {
  bucket = aws_s3_bucket.scans.id

  rule {
    id     = "abort-stale-uploads"
    status = "Enabled"
    filter {
      prefix = "scans/"
    }
    abort_incomplete_multipart_upload {
      days_after_initiation = 2
    }
  }
}

resource "aws_s3_bucket_notification" "scans" {
  bucket      = aws_s3_bucket.scans.id
  eventbridge = true
}

resource "aws_ecr_repository" "pipeline" {
  name                 = "${var.prefix}-pipeline"
  image_tag_mutability = "MUTABLE"
  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_ecr_lifecycle_policy" "pipeline" {
  repository = aws_ecr_repository.pipeline.name
  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Drop untagged images after a week"
        selection    = { tagStatus = "untagged", countType = "sinceImagePushed", countUnit = "days", countNumber = 7 }
        action       = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "Keep the last 3 base images (the heavy layer, tagged base-<hash>)"
        selection    = { tagStatus = "tagged", tagPrefixList = ["base-"], countType = "imageCountMoreThan", countNumber = 3 }
        action       = { type = "expire" }
      },
    ]
  })
}

resource "aws_s3_bucket_cors_configuration" "scans" {
  bucket = aws_s3_bucket.scans.id

  cors_rule {
    allowed_methods = ["GET", "HEAD"]
    allowed_origins = ["*"]
    allowed_headers = ["*"]
    max_age_seconds = 3600
  }
}
