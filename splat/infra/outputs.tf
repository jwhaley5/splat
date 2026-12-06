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

output "auth_domain_url" {
  description = "Cognito sign-in domain. Its /oauth2/idpresponse path is the redirect URI registered in the Google client."
  value       = "https://${aws_cognito_user_pool_domain.auth.domain}.auth.${var.region}.amazoncognito.com"
}

output "user_pool_id" {
  value = aws_cognito_user_pool.users.id
}

output "user_pool_client_id" {
  value = aws_cognito_user_pool_client.app.id
}

output "auth_issuer" {
  value = "https://cognito-idp.${var.region}.amazonaws.com/${aws_cognito_user_pool.users.id}"
}

output "scan_table" {
  value = aws_dynamodb_table.scans.name
}
