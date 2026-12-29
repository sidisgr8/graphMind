variable "environment" {
  description = "Deployment environment (dev | staging | prod)"
  type        = string
  default     = "dev"
}

variable "location" {
  description = "Azure region"
  type        = string
  default     = "eastus2"
}

variable "project_name" {
  description = "Short lowercase prefix for Azure resource naming"
  type        = string
  default     = "graphmind"
}

variable "postgres_sku_name" {
  type    = string
  default = "B_Standard_B1ms"
}

variable "postgres_admin_username" {
  type    = string
  default = "gmadmin"
}

variable "postgres_admin_password" {
  type      = string
  sensitive = true
}

variable "acr_sku" {
  type    = string
  default = "Basic"
}

variable "search_sku" {
  type    = string
  default = "free"
}

variable "api_image_tag" {
  type    = string
  default = "latest"
}

variable "tags" {
  type = map(string)
  default = {
    project    = "GraphMind"
    managed_by = "terraform"
  }
}
