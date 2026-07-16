---
title: "CLI & Operations"
description: "AWS CLI for DynamoDB — tables, queries, backups, remote access patterns, and operational commands."
difficulty: intermediate
tags: ["dynamodb", "cli", "aws", "operations", "remote"]
order: 8
---

## AWS CLI Setup

```bash
# Install & configure
aws configure
# AWS Access Key ID / Secret / Region / output

# Or use named profile
aws configure --profile prod
export AWS_PROFILE=prod

# Verify identity
aws sts get-caller-identity
```

DynamoDB is a managed cloud API — there is no SSH into a database host. “Remote access” means IAM + VPC endpoints + CLI/SDK from your machine or apps.

---

## Table Operations

```bash
# List tables
aws dynamodb list-tables

# Describe table
aws dynamodb describe-table --table-name Users

# Create table (on-demand)
aws dynamodb create-table \
  --table-name Users \
  --attribute-definitions \
    AttributeName=PK,AttributeType=S \
    AttributeName=SK,AttributeType=S \
  --key-schema \
    AttributeName=PK,KeyType=HASH \
    AttributeName=SK,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST

# Delete table (DANGEROUS)
aws dynamodb delete-table --table-name Users

# Update capacity (provisioned mode)
aws dynamodb update-table --table-name Users \
  --provisioned-throughput ReadCapacityUnits=10,WriteCapacityUnits=5
```

---

## Item Operations (Shell)

```bash
# Put item
aws dynamodb put-item --table-name Users \
  --item '{"PK":{"S":"USER#1"},"SK":{"S":"PROFILE"},"name":{"S":"Alice"}}'

# Get item
aws dynamodb get-item --table-name Users \
  --key '{"PK":{"S":"USER#1"},"SK":{"S":"PROFILE"}}'

# Query
aws dynamodb query --table-name Users \
  --key-condition-expression "PK = :pk" \
  --expression-attribute-values '{":pk":{"S":"USER#1"}}'

# Scan (avoid in prod at scale)
aws dynamodb scan --table-name Users --max-items 20

# Delete item
aws dynamodb delete-item --table-name Users \
  --key '{"PK":{"S":"USER#1"},"SK":{"S":"PROFILE"}}'
```

---

## Local DynamoDB (Dev)

```bash
# Docker local endpoint
docker run -p 8000:8000 amazon/dynamodb-local

# Point CLI at local
aws dynamodb list-tables \
  --endpoint-url http://localhost:8000 \
  --region us-east-1
```

---

## Remote / Network Access Patterns

```bash
# Public AWS API (default) — needs IAM credentials
aws dynamodb list-tables --region us-east-1

# Private connectivity: VPC Interface Endpoint for DynamoDB
# (create via console/CLI — no public internet required from VPC)

# Temporary credentials via SSO / assume role
aws sso login --profile prod
aws dynamodb list-tables --profile prod
```

There is no classic SSH tunnel to DynamoDB. Use:

- IAM users/roles + least privilege
- VPC endpoints for private access
- AWS CloudShell or bastion with IAM role for interactive ops

---

## Backup & Restore

```bash
# On-demand backup
aws dynamodb create-backup \
  --table-name Users \
  --backup-name users-$(date +%F)

# List backups
aws dynamodb list-backups --table-name Users

# Restore to new table
aws dynamodb restore-table-from-backup \
  --target-table-name UsersRestored \
  --backup-arn arn:aws:dynamodb:...

# Point-in-time recovery (enable first)
aws dynamodb update-continuous-backups \
  --table-name Users \
  --point-in-time-recovery-specification PointInTimeRecoveryEnabled=true

aws dynamodb restore-table-to-point-in-time \
  --source-table-name Users \
  --target-table-name UsersPitr \
  --use-latest-restorable-time
```

---

## Monitoring & Ops

```bash
# CloudWatch metrics
aws cloudwatch get-metric-statistics \
  --namespace AWS/DynamoDB \
  --metric-name ConsumedReadCapacityUnits \
  --dimensions Name=TableName,Value=Users \
  --start-time 2024-01-01T00:00:00Z \
  --end-time 2024-01-02T00:00:00Z \
  --period 3600 --statistics Sum

# Contributor Insights / describe limits
aws dynamodb describe-limits

# TTL status
aws dynamodb describe-time-to-live --table-name Users
```

---

## IAM Policy Snippet (Ops Role)

```json
{
  "Effect": "Allow",
  "Action": [
    "dynamodb:ListTables",
    "dynamodb:DescribeTable",
    "dynamodb:Query",
    "dynamodb:GetItem",
    "dynamodb:CreateBackup",
    "dynamodb:RestoreTableFromBackup"
  ],
  "Resource": "arn:aws:dynamodb:us-east-1:123456789012:table/Users*"
}
```

---

## Production Tips

- Prefer **IAM roles** over long-lived access keys
- Enable **PITR** on critical tables
- Use VPC endpoints for private workloads
- Never `scan` large tables in production without filters/pagination strategy
- Watch throttling metrics and adapt capacity or on-demand mode
