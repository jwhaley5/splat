locals {
  google_client_file   = coalesce(var.google_client_file, "${path.module}/../../.secrets/google-oauth-client.json")
  google_client_secret = sensitive(jsondecode(file(local.google_client_file)).web.client_secret)
  auth_domain_prefix   = "${var.prefix}-${data.aws_caller_identity.current.account_id}"
}

data "archive_file" "pre_signup" {
  type        = "zip"
  source_file = "${path.module}/../auth/pre_signup.py"
  output_path = "${path.module}/build/pre_signup.zip"
}

resource "aws_iam_role" "pre_signup" {
  name               = "${var.prefix}-pre-signup"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "pre_signup_logs" {
  role       = aws_iam_role.pre_signup.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "pre_signup" {
  name              = "/aws/lambda/${var.prefix}-pre-signup"
  retention_in_days = 14
}

resource "aws_lambda_function" "pre_signup" {
  function_name    = "${var.prefix}-pre-signup"
  role             = aws_iam_role.pre_signup.arn
  runtime          = "python3.15"
  handler          = "pre_signup.handler"
  filename         = data.archive_file.pre_signup.output_path
  source_code_hash = data.archive_file.pre_signup.output_base64sha256
  timeout          = 5

  environment {
    variables = {
      INVITED_EMAILS = join(",", var.invited_emails)
    }
  }

  depends_on = [aws_cloudwatch_log_group.pre_signup]
}

resource "aws_lambda_permission" "pre_signup" {
  statement_id  = "AllowCognito"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.pre_signup.function_name
  principal     = "cognito-idp.amazonaws.com"
  source_arn    = aws_cognito_user_pool.users.arn
}

resource "aws_cognito_user_pool" "users" {
  name                     = "${var.prefix}-users"
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration        = "OFF"
  # Scans are owned by a user's id in this pool, so replacing the pool would orphan every scan.
  deletion_protection = "ACTIVE"

  admin_create_user_config {
    allow_admin_create_user_only = false
  }

  lambda_config {
    pre_sign_up = aws_lambda_function.pre_signup.arn
  }
}

resource "aws_cognito_user_pool_domain" "auth" {
  domain       = local.auth_domain_prefix
  user_pool_id = aws_cognito_user_pool.users.id
}

resource "aws_cognito_identity_provider" "google" {
  user_pool_id  = aws_cognito_user_pool.users.id
  provider_name = "Google"
  provider_type = "Google"

  provider_details = {
    client_id        = var.google_client_id
    client_secret    = local.google_client_secret
    authorize_scopes = "openid email profile"
  }

  attribute_mapping = {
    email          = "email"
    email_verified = "email_verified"
    name           = "name"
    # Google's profile photo address; the web client shows it in its header. Refreshed at each sign-in.
    picture  = "picture"
    username = "sub"
  }

  # Cognito fills in Google's endpoints itself; without this every plan tries to remove them.
  lifecycle {
    ignore_changes = [
      provider_details["attributes_url"],
      provider_details["attributes_url_add_attributes"],
      provider_details["authorize_url"],
      provider_details["oidc_issuer"],
      provider_details["token_request_method"],
      provider_details["token_url"],
    ]
  }
}

resource "aws_cognito_user_pool_client" "app" {
  name         = "${var.prefix}-app"
  user_pool_id = aws_cognito_user_pool.users.id

  generate_secret                      = false
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email", "profile"]
  callback_urls                        = var.app_callback_urls
  logout_urls                          = var.app_logout_urls
  supported_identity_providers         = ["Google"]
  # Refresh-token rotation is incompatible with ALLOW_REFRESH_TOKEN_AUTH. The app refreshes through the
  # token endpoint instead. SRP is never used: the pre-sign-up check refuses password sign-ups.
  explicit_auth_flows           = ["ALLOW_USER_SRP_AUTH"]
  enable_token_revocation       = true
  prevent_user_existence_errors = "ENABLED"

  access_token_validity  = 60
  id_token_validity      = 60
  refresh_token_validity = 30
  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }

  refresh_token_rotation {
    feature                    = "ENABLED"
    retry_grace_period_seconds = 30
  }

  depends_on = [aws_cognito_identity_provider.google]
}
