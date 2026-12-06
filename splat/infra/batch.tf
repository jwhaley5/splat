data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}

resource "aws_security_group" "batch" {
  name_prefix = "${var.prefix}-batch-"
  description = "Splat pipeline jobs: outbound only"
  vpc_id      = data.aws_vpc.default.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  lifecycle {
    create_before_destroy = true
  }
}

data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

data "aws_iam_policy_document" "ecs_tasks_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "ecs_instance" {
  name               = "${var.prefix}-batch-instance"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "ecs_instance" {
  for_each = toset([
    "arn:aws:iam::aws:policy/service-role/AmazonEC2ContainerServiceforEC2Role",
    "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore",
  ])
  role       = aws_iam_role.ecs_instance.name
  policy_arn = each.value
}

resource "aws_iam_instance_profile" "ecs_instance" {
  name = "${var.prefix}-batch-instance"
  role = aws_iam_role.ecs_instance.name
}

resource "aws_iam_role" "job_execution" {
  name               = "${var.prefix}-job-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
}

resource "aws_iam_role_policy_attachment" "job_execution" {
  role       = aws_iam_role.job_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role" "job" {
  name               = "${var.prefix}-job"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
}

data "aws_iam_policy_document" "job" {
  statement {
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.scans.arn}/scans/*", "${aws_s3_bucket.scans.arn}/work/*"]
  }
  statement {
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.scans.arn]
  }
  statement {
    actions   = ["dynamodb:UpdateItem"]
    resources = [aws_dynamodb_table.scans.arn]
  }
  statement {
    actions   = ["dynamodb:Query"]
    resources = ["${aws_dynamodb_table.scans.arn}/index/by-scan"]
  }
}

resource "aws_iam_role_policy" "job" {
  name   = "scan-bucket"
  role   = aws_iam_role.job.id
  policy = data.aws_iam_policy_document.job.json
}

resource "aws_launch_template" "batch" {
  name_prefix = "${var.prefix}-batch-"

  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size           = 100
      volume_type           = "gp3"
      encrypted             = true
      delete_on_termination = true
    }
  }

  tag_specifications {
    resource_type = "instance"
    tags = {
      Name    = "${var.prefix}-batch-gpu"
      Purpose = "Splat Studio GPU job: turns scan videos into Gaussian splats (AWS Batch Spot)"
      Owner   = "project-owner"
    }
  }

  tag_specifications {
    resource_type = "volume"
    tags = {
      Name    = "${var.prefix}-batch-gpu"
      Purpose = "Splat Studio GPU job: turns scan videos into Gaussian splats (AWS Batch Spot)"
      Owner   = "project-owner"
    }
  }

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }
}

resource "aws_batch_compute_environment" "gpu_spot" {
  name_prefix = "${var.prefix}-gpu-spot-"
  type        = "MANAGED"

  compute_resources {
    type                = "SPOT"
    allocation_strategy = "SPOT_PRICE_CAPACITY_OPTIMIZED"
    min_vcpus           = 0
    max_vcpus           = var.max_vcpus
    instance_type       = var.gpu_instance_types
    instance_role       = aws_iam_instance_profile.ecs_instance.arn
    subnets             = data.aws_subnets.default.ids
    security_group_ids  = [aws_security_group.batch.id]

    launch_template {
      launch_template_id = aws_launch_template.batch.id
      version            = aws_launch_template.batch.latest_version
    }
  }

  depends_on = [aws_iam_role_policy_attachment.ecs_instance]

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_batch_job_queue" "pipeline" {
  name     = "${var.prefix}-pipeline"
  state    = "ENABLED"
  priority = 1

  compute_environment_order {
    order               = 1
    compute_environment = aws_batch_compute_environment.gpu_spot.arn
  }
}

resource "aws_cloudwatch_log_group" "job" {
  name              = "/aws/batch/${var.prefix}-pipeline"
  retention_in_days = 14
}

resource "aws_batch_job_definition" "pipeline" {
  name                  = "${var.prefix}-pipeline"
  type                  = "container"
  platform_capabilities = ["EC2"]

  parameters = {
    bucket = aws_s3_bucket.scans.id
    key    = "scans/unset/input/scan.mov"
  }

  container_properties = jsonencode({
    image            = "${aws_ecr_repository.pipeline.repository_url}:${var.image_tag}"
    command          = ["python", "-m", "splat_pipeline.run_job", "--bucket", "Ref::bucket", "--key", "Ref::key"]
    jobRoleArn       = aws_iam_role.job.arn
    executionRoleArn = aws_iam_role.job_execution.arn
    resourceRequirements = [
      { type = "VCPU", value = "4" },
      { type = "MEMORY", value = "12000" },
      { type = "GPU", value = "1" },
    ]
    environment = [
      { name = "NVIDIA_DRIVER_CAPABILITIES", value = "compute,utility,graphics" },
      { name = "TABLE_NAME", value = aws_dynamodb_table.scans.name },
    ]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.job.name
        "awslogs-region"        = var.region
        "awslogs-stream-prefix" = "job"
      }
    }
  })

  retry_strategy {
    attempts = 2
    evaluate_on_exit {
      action           = "RETRY"
      on_status_reason = "Host EC2*"
    }
    evaluate_on_exit {
      action    = "EXIT"
      on_reason = "*"
    }
  }

  timeout {
    attempt_duration_seconds = var.job_timeout_seconds
  }
}
