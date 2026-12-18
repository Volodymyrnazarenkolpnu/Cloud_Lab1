resource "azurerm_subnet" "function_subnet" {
  name                 = "function-subnet"
  resource_group_name  = azurerm_resource_group.rg.name
  virtual_network_name = azurerm_virtual_network.vnet.name
  address_prefixes     = ["10.0.6.0/24"]

  delegation {
    name = "flex-consumption-delegation"
    service_delegation {
      name    = "Microsoft.App/environments"
      actions = ["Microsoft.Network/virtualNetworks/subnets/action"]
    }
  }
}

resource "azurerm_network_security_rule" "allow_functions_to_db" {
  name                        = "Allow-From-Functions-Subnet"
  priority                    = 110
  direction                   = "Inbound"
  access                      = "Allow"
  protocol                    = "Tcp"
  source_port_range           = "*"
  destination_port_range      = "3306"
  source_address_prefix       = "10.0.6.0/24"
  destination_address_prefix  = "*"
  resource_group_name         = azurerm_resource_group.rg.name
  network_security_group_name = azurerm_network_security_group.db_nsg.name
}

resource "azurerm_storage_account" "iot_sa" {
  name                     = "${var.prefix}iotsa"
  resource_group_name      = azurerm_resource_group.rg.name
  location                 = azurerm_resource_group.rg.location
  account_tier             = "Standard"
  account_replication_type = "LRS"
}

resource "azurerm_storage_container" "deployment_package" {
  name                  = "deploymentpackage"
  storage_account_id    = azurerm_storage_account.iot_sa.id
  container_access_type = "private"
}

resource "azurerm_storage_queue" "telemetry_queue" {
  name                 = "telemetry-queue"
  storage_account_id = azurerm_storage_account.iot_sa.id
}

resource "azurerm_storage_queue" "telemetry_dlq" {
  name                 = "telemetry-queue-poison"
  storage_account_id = azurerm_storage_account.iot_sa.id
}

resource "azurerm_storage_queue" "db_write_queue" {
  name                 = "db-write-queue"
  storage_account_id = azurerm_storage_account.iot_sa.id
}

resource "azurerm_storage_container" "camera_snapshots" {
  name                  = "camera-snapshots"
  storage_account_id    = azurerm_storage_account.iot_sa.id
  container_access_type = "private"
}

resource "azurerm_cosmosdb_account" "cosmos" {
  name                = "${var.prefix}-cosmos"
  location            = azurerm_resource_group.rg.location
  resource_group_name = azurerm_resource_group.rg.name
  offer_type          = "Standard"
  kind                = "GlobalDocumentDB"

  capabilities {
    name = "EnableServerless"
  }

  consistency_policy {
    consistency_level = "Session"
  }

  geo_location {
    location          = azurerm_resource_group.rg.location
    failover_priority = 0
  }
}

resource "azurerm_cosmosdb_sql_database" "iot_nosql_db" {
  name                = "raw_telemetry"
  resource_group_name = azurerm_resource_group.rg.name
  account_name        = azurerm_cosmosdb_account.cosmos.name
}

resource "azurerm_cosmosdb_sql_container" "measurements_container" {
  name                = "measurements"
  resource_group_name = azurerm_resource_group.rg.name
  account_name        = azurerm_cosmosdb_account.cosmos.name
  database_name       = azurerm_cosmosdb_sql_database.iot_nosql_db.name
  partition_key_paths = ["/sensor_id"]
}

resource "azurerm_service_plan" "flex_plan" {
  name                = "${var.prefix}-flex-plan"
  resource_group_name = azurerm_resource_group.rg.name
  location            = azurerm_resource_group.rg.location
  os_type             = "Linux"
  sku_name            = "FC1"
}

resource "azurerm_function_app_flex_consumption" "iot_functions" {
  name                = "${var.prefix}-fn"
  resource_group_name = azurerm_resource_group.rg.name
  location            = azurerm_resource_group.rg.location

  service_plan_id = azurerm_service_plan.flex_plan.id

  storage_container_type      = "blobContainer"
  storage_container_endpoint  = "${azurerm_storage_account.iot_sa.primary_blob_endpoint}${azurerm_storage_container.deployment_package.name}"
  storage_authentication_type = "StorageAccountConnectionString"
  storage_access_key          = azurerm_storage_account.iot_sa.primary_access_key

  runtime_name           = "node"
  runtime_version        = "20"
  maximum_instance_count = 50
  instance_memory_in_mb  = 2048

  virtual_network_subnet_id = azurerm_subnet.function_subnet.id

  site_config {}

  app_settings = {
    "AzureWebJobsStorage"      = azurerm_storage_account.iot_sa.primary_connection_string

    "INGEST_API_KEY" = "sensor-secret-key-999"
    "DB_HOST"        = azurerm_mysql_flexible_server.db.fqdn
    "DB_USER"        = "mysqladmin"
    "DB_PASSWORD"    = var.db_password
    "DB_NAME"        = "WEB"

    "COSMOS_CONNECTION_STRING" = azurerm_cosmosdb_account.cosmos.primary_sql_connection_string

    "COSMOS_CONNECTION_STRING" = azurerm_cosmosdb_account.cosmos.primary_sql_connection_string
    "CAMERA_STORAGE_ACCOUNT"   = azurerm_storage_account.iot_sa.name
    "CAMERA_STORAGE_KEY"       = azurerm_storage_account.iot_sa.primary_access_key
    "CAMERA_CONTAINER"         = azurerm_storage_container.camera_snapshots.name
  }
}
