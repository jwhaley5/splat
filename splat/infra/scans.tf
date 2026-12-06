resource "aws_dynamodb_table" "scans" {
  name         = "${var.prefix}-scans"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "ownerSub"
  range_key    = "scanId"

  attribute {
    name = "ownerSub"
    type = "S"
  }

  attribute {
    name = "scanId"
    type = "S"
  }

  # Lets the job, which only knows a scan's id, find its owner.
  global_secondary_index {
    name            = "by-scan"
    hash_key        = "scanId"
    projection_type = "ALL"
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }
}

resource "aws_apigatewayv2_authorizer" "jwt" {
  api_id           = aws_apigatewayv2_api.api.id
  name             = "cognito"
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]

  jwt_configuration {
    audience = [aws_cognito_user_pool_client.app.id]
    issuer   = "https://cognito-idp.${var.region}.amazonaws.com/${aws_cognito_user_pool.users.id}"
  }
}
