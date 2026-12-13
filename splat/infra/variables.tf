variable "region" {
  type    = string
  default = "us-east-1"
}

variable "allowed_account_ids" {
  description = "Optional allowlist of AWS accounts in which this stack may be managed."
  type        = list(string)
  default     = null
}

variable "prefix" {
  description = "Name prefix for every resource."
  type        = string
  default     = "splat-studio"
}

variable "scan_upload_trigger_enabled" {
  description = "Enable automatic Batch jobs for uploaded scans. Disable during historical data migration."
  type        = bool
  default     = true
}

variable "scan_bucket_account_regional" {
  description = "Create the scan bucket in the account-regional namespace with migration-safe security controls."
  type        = bool
  default     = false
}

variable "migration_source_principal_arn" {
  description = "Temporary source principal allowed to copy objects into the destination bucket; remove after migration."
  type        = string
  default     = null
}

variable "gpu_instance_types" {
  type    = list(string)
  default = ["g6.xlarge", "g5.xlarge", "g6.2xlarge", "g5.2xlarge"]
}

variable "max_vcpus" {
  description = "Caps GPU spend. 32 allows four 2xlarge GPU instances at once."
  type        = number
  default     = 32
}

variable "job_timeout_seconds" {
  type    = number
  default = 5400
}

variable "image_tag" {
  type    = string
  default = "latest"
}

variable "google_client_id" {
  description = "Client ID of the Google OAuth web client used for sign-in. Not secret."
  type        = string
}

variable "google_client_file" {
  description = "Path to the client JSON downloaded from Google. Holds the secret, so it is gitignored. Defaults to .secrets/google-oauth-client.json at the repository root."
  type        = string
  default     = null
}

variable "invited_emails" {
  description = "Google account emails allowed to sign in."
  type        = list(string)
}

variable "app_callback_urls" {
  description = "Where sign-in returns to in the app."
  type        = list(string)
  default     = ["splatstudio://auth/callback"]
}

variable "web_origins" {
  description = "Origins the web client is served from, allowed to call the API from a browser."
  type        = list(string)
  default     = ["http://localhost:5173"]
}

variable "app_logout_urls" {
  description = "Where sign-out returns to in the app."
  type        = list(string)
  default     = ["splatstudio://auth/signout"]
}
