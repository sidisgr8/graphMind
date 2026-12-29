output "resource_group_name" {
  value = azurerm_resource_group.main.name
}

output "api_fqdn" {
  value = azurerm_container_app.api.ingress[0].fqdn
}

output "acr_login_server" {
  value = azurerm_container_registry.main.login_server
}

output "storage_web_endpoint" {
  value = azurerm_storage_account.main.primary_web_endpoint
}

output "key_vault_uri" {
  value = azurerm_key_vault.main.vault_uri
}

output "app_insights_id" {
  value = azurerm_application_insights.main.id
}
