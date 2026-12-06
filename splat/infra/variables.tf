variable "region" {
  type    = string
  default = "us-east-1"
}

variable "prefix" {
  description = "Name prefix for every resource."
  type        = string
  default     = "splat-studio"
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
