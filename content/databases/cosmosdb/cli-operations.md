---
title: "CLI & Operations"
description: "Azure CLI, Data Explorer, connection strings, remote access, and ops commands for Cosmos DB."
difficulty: intermediate
tags: ["cosmosdb", "cli", "azure", "operations", "remote"]
order: 8
---

## Azure CLI — Account & Resources

```bash
# Login
az login
az account set --subscription "My Subscription"

# List Cosmos DB accounts
az cosmosdb list --resource-group my-rg -o table

# Show account details / endpoints
az cosmosdb show --name my-cosmos --resource-group my-rg

# List keys (primary/secondary)
az cosmosdb keys list --name my-cosmos --resource-group my-rg --type keys

# Connection strings
az cosmosdb keys list --name my-cosmos --resource-group my-rg --type connection-strings
```

---

## SQL API — Database & Container Ops

```bash
# Create database
az cosmosdb sql database create \
  --account-name my-cosmos -g my-rg --name mydb

# Create container with partition key
az cosmosdb sql container create \
  --account-name my-cosmos -g my-rg \
  --database-name mydb --name users \
  --partition-key-path "/userId" --throughput 400

# List containers
az cosmosdb sql container list \
  --account-name my-cosmos -g my-rg --database-name mydb

# Update throughput (RU/s)
az cosmosdb sql container throughput update \
  --account-name my-cosmos -g my-rg \
  --database-name mydb --name users --throughput 1000
```

---

## Remote Access & Connection

Cosmos DB is cloud-hosted — you connect via HTTPS endpoint, not SSH to a VM.

```bash
# Endpoint format
# https://my-cosmos.documents.azure.com:443/

# Firewall / networking
az cosmosdb update --name my-cosmos -g my-rg \
  --ip-range-filter "203.0.113.0/24,AzureCloud"

# Enable VNet / private endpoint (preferred for production)
az cosmosdb update --name my-cosmos -g my-rg \
  --enable-virtual-network true
```

### Connection string (apps)

```text
AccountEndpoint=https://my-cosmos.documents.azure.com:443/;
AccountKey=<PRIMARY_KEY>;
```

### Emulator (local)

```bash
# Windows: install Azure Cosmos DB Emulator
# Connect to: https://localhost:8081/
# Default key is published in Microsoft docs

# Linux/macOS: Docker emulator (preview)
docker run -p 8081:8081 -p 10250-10255:10250-10255 mcr.microsoft.com/cosmosdb/linux/azure-cosmos-emulator
```

---

## Data Plane — Query Tools

```bash
# Azure portal → Data Explorer (interactive queries)

# Azure CLI query via rest (example with curl + key)
# Prefer SDKs (Node, .NET, Python, Java) for app traffic

# Install Cosmos DB desktop tools / VS Code Azure Databases extension
```

### Sample SQL API query (Data Explorer)

```sql
SELECT * FROM c WHERE c.userId = "u123"
SELECT VALUE COUNT(1) FROM c
```

---

## Backup & Restore

```bash
# Continuous backup / point-in-time restore (account setting)
az cosmosdb show --name my-cosmos -g my-rg \
  --query "backupPolicy"

# Restore (continuous mode) — use portal or restore API
# Periodic backup: restore to a new account from backup

# Export data: Azure Data Factory / Spark / change feed consumers
```

---

## Monitoring & Ops

```bash
# Metrics via Azure Monitor
az monitor metrics list \
  --resource /subscriptions/.../databaseAccounts/my-cosmos \
  --metric "TotalRequestUnits" --interval PT1H

# Failover priority / regions
az cosmosdb show --name my-cosmos -g my-rg \
  --query "locations"

# Manual failover (force)
az cosmosdb failover-priority-change \
  --name my-cosmos -g my-rg \
  --failover-policies "eastus=0" "westus=1"
```

---

## Key Rotation

```bash
# Regenerate secondary key, update apps, then regenerate primary
az cosmosdb keys regenerate \
  --name my-cosmos -g my-rg --key-kind secondary
```

---

## Production Tips

- Prefer **Private Endpoints** / VNet over public IP allowlists
- Use least-privilege keys or Azure AD RBAC where supported
- Monitor RU consumption and throttling (`429` responses)
- Use autoscale RUs for spiky workloads
- Never commit account keys to git — use Key Vault / Managed Identity
