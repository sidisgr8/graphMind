terraform {
  required_version = ">= 1.7.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }

  # Uncomment and configure remote state before running in shared environments.
  # backend "azurerm" {
  #   resource_group_name  = "rg-graphmind-tfstate"
  #   storage_account_name = "stgraphmindtfstate"
  #   container_name       = "tfstate"
  #   key                  = "graphmind.terraform.tfstate"
  # }
}

provider "azurerm" {
  features {
    key_vault {
      purge_soft_delete_on_destroy    = false
      recover_soft_deleted_key_vaults = true
    }
  }
}
