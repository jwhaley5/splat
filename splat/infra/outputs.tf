output "bucket" {
  value = aws_s3_bucket.scans.id
}

output "ecr_repository_url" {
  value = aws_ecr_repository.pipeline.repository_url
}

output "api_url" {
  value = aws_apigatewayv2_api.api.api_endpoint
}

output "api_key_secret_arn" {
  value = aws_secretsmanager_secret.api_key.arn
}

output "job_queue" {
  value = aws_batch_job_queue.pipeline.name
}

output "job_definition" {
  value = aws_batch_job_definition.pipeline.name
}

output "api_key" {
  value     = random_password.api_key.result
  sensitive = true
}
