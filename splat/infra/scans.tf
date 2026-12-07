# One row per scan, keyed by the scan's id alone, so "create this id unless it exists" is a single atomic write
# that two users cannot both win. The by-owner index lists a user's scans.
resource "aws_dynamodb_table" "scans" {
  name         = "${var.prefix}-scans"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "scanId"

  attribute {
    name = "scanId"
    type = "S"
  }

  attribute {
    name = "ownerSub"
    type = "S"
  }

  global_secondary_index {
    name            = "by-owner"
    hash_key        = "ownerSub"
    range_key       = "scanId"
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
