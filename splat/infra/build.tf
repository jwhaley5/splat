# Builds the job image in AWS, so nobody has to emulate amd64 on a laptop.
# Upload the source with scripts/build-image.sh, which also starts the build.

resource "aws_cloudwatch_log_group" "build" {
  name              = "/aws/codebuild/${var.prefix}-pipeline-image"
  retention_in_days = 14
}

data "aws_iam_policy_document" "build_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["codebuild.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "build" {
  name               = "${var.prefix}-image-build"
  assume_role_policy = data.aws_iam_policy_document.build_assume.json
}

data "aws_iam_policy_document" "build" {
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.build.arn}:*"]
  }
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.scans.arn}/build/*"]
  }
  statement {
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }
  statement {
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:GetDownloadUrlForLayer",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = [aws_ecr_repository.pipeline.arn]
  }
}

resource "aws_iam_role_policy" "build" {
  name   = "build-image"
  role   = aws_iam_role.build.id
  policy = data.aws_iam_policy_document.build.json
}

resource "aws_codebuild_project" "pipeline_image" {
  name          = "${var.prefix}-pipeline-image"
  description   = "Builds and pushes the Splat Studio job container"
  service_role  = aws_iam_role.build.arn
  build_timeout = 60

  source {
    type      = "S3"
    location  = "${aws_s3_bucket.scans.id}/build/pipeline.zip"
    buildspec = <<-EOT
      version: 0.2
      phases:
        pre_build:
          commands:
            - aws ecr get-login-password --region $AWS_REGION | docker login --username AWS --password-stdin $ECR_REGISTRY
        build:
          commands:
            - |
              set -e
              if [ "$TARGET" = "base" ]; then
                docker build -f Dockerfile.base -t $ECR_REPO:$BASE_TAG .
                docker run --rm $ECR_REPO:$BASE_TAG python -c "import cv2, numpy, pycolmap, torch, gsplat; import gsplat.cuda._backend as backend; print('base imports ok', pycolmap.__version__, torch.__version__, gsplat.__version__, 'gsplat backend', backend._C is not None)"
              else
                docker build --build-arg BASE_IMAGE=$ECR_REPO:$BASE_TAG -t $ECR_REPO:$IMAGE_TAG .
                docker run --rm $ECR_REPO:$IMAGE_TAG python -c "import splat_pipeline.run_job; print('job imports ok')"
              fi
        post_build:
          commands:
            - |
              set -e
              if [ "$CODEBUILD_BUILD_SUCCEEDING" != "1" ]; then echo "Build failed, not pushing"; exit 1; fi
              if [ "$TARGET" = "base" ]; then docker push $ECR_REPO:$BASE_TAG; else docker push $ECR_REPO:$IMAGE_TAG; fi
    EOT
  }

  artifacts {
    type = "NO_ARTIFACTS"
  }

  environment {
    compute_type    = "BUILD_GENERAL1_LARGE"
    image           = "aws/codebuild/standard:7.0"
    type            = "LINUX_CONTAINER"
    privileged_mode = true

    environment_variable {
      name  = "ECR_REPO"
      value = aws_ecr_repository.pipeline.repository_url
    }
    environment_variable {
      name  = "ECR_REGISTRY"
      value = split("/", aws_ecr_repository.pipeline.repository_url)[0]
    }
    environment_variable {
      name  = "IMAGE_TAG"
      value = var.image_tag
    }
    # Overridden per build by scripts/build-image.sh.
    environment_variable {
      name  = "TARGET"
      value = "job"
    }
    environment_variable {
      name  = "BASE_TAG"
      value = "base-unset"
    }
  }

  cache {
    type  = "LOCAL"
    modes = ["LOCAL_DOCKER_LAYER_CACHE"]
  }

  logs_config {
    cloudwatch_logs {
      group_name = aws_cloudwatch_log_group.build.name
    }
  }
}

output "build_project" {
  value = aws_codebuild_project.pipeline_image.name
}
