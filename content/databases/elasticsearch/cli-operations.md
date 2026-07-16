---
title: "CLI & Operations"
description: "curl/_cat APIs, elasticsearch CLI, remote access, cluster ops, backup, and admin commands."
difficulty: intermediate
tags: ["elasticsearch", "cli", "curl", "operations", "remote"]
order: 8
---

## Connecting (HTTP / curl)

Elasticsearch is HTTP-based. Most ops use `curl`, Kibana Dev Tools, or `elasticsearch-cli` wrappers.

```bash
# Cluster health
curl -s http://localhost:9200/_cluster/health?pretty

# Node info
curl -s http://localhost:9200/
curl -s http://localhost:9200/_cat/nodes?v

# With auth (Elastic Stack security)
curl -u elastic:password http://localhost:9200/_cluster/health?pretty

# TLS
curl -u elastic:password https://es.example.com:9200/_cluster/health?pretty \
  --cacert ca.crt
```

### Handy `_cat` APIs

| Endpoint | Purpose |
|----------|---------|
| `/_cat/health?v` | Cluster health |
| `/_cat/nodes?v` | Nodes |
| `/_cat/indices?v` | Indices |
| `/_cat/shards?v` | Shard allocation |
| `/_cat/allocation?v` | Disk allocation |
| `/_cat/pending_tasks?v` | Pending tasks |

```bash
curl -s "http://localhost:9200/_cat/indices?v&s=store.size:desc"
```

---

## Remote Access

```bash
# Direct remote HTTPS
curl -u elastic:pass https://es.example.com:9200/_cat/health?v

# SSH tunnel
ssh -L 9200:localhost:9200 user@bastion.example.com -N
curl http://127.0.0.1:9200/_cat/health?v

# Kibana remote (often on 5601)
# Tunnel Kibana similarly if needed
ssh -L 5601:localhost:5601 user@bastion.example.com -N
```

### Server-side (elasticsearch.yml)

```yaml
network.host: 0.0.0.0
http.port: 9200
discovery.type: single-node   # local only — use proper discovery in prod

xpack.security.enabled: true
# Prefer reverse proxy / VPN; never leave open to internet without auth + TLS
```

```bash
sudo systemctl restart elasticsearch
```

---

## Service Management

```bash
# systemd
sudo systemctl start elasticsearch
sudo systemctl stop elasticsearch
sudo systemctl restart elasticsearch
sudo systemctl status elasticsearch

# Docker
docker start es01
docker stop es01
docker logs -f es01
```

---

## Index Operations

```bash
# Create index
curl -X PUT "http://localhost:9200/articles" -H 'Content-Type: application/json' -d '{
  "settings": { "number_of_shards": 1, "number_of_replicas": 1 },
  "mappings": {
    "properties": {
      "title": { "type": "text" },
      "views": { "type": "integer" }
    }
  }
}'

# Index a document
curl -X POST "http://localhost:9200/articles/_doc" -H 'Content-Type: application/json' -d '{
  "title": "Database Indexing", "views": 100
}'

# Search
curl -X GET "http://localhost:9200/articles/_search?pretty" -H 'Content-Type: application/json' -d '{
  "query": { "match": { "title": "database" } }
}'

# Delete index
curl -X DELETE "http://localhost:9200/articles"
```

---

## Cluster Ops

```bash
# Allocation / reroute explain
curl -s "http://localhost:9200/_cluster/allocation/explain?pretty"

# Change replica count
curl -X PUT "http://localhost:9200/articles/_settings" -H 'Content-Type: application/json' -d '{
  "index": { "number_of_replicas": 2 }
}'

# Flush / refresh
curl -X POST "http://localhost:9200/articles/_refresh"
curl -X POST "http://localhost:9200/articles/_flush"

# Exclude node from allocation (maintenance)
curl -X PUT "http://localhost:9200/_cluster/settings" -H 'Content-Type: application/json' -d '{
  "transient": {
    "cluster.routing.allocation.exclude._name": "node-3"
  }
}'
```

---

## Snapshot Backup & Restore

```bash
# Register FS repository (path.repo must be set in elasticsearch.yml)
curl -X PUT "http://localhost:9200/_snapshot/backup_repo" -H 'Content-Type: application/json' -d '{
  "type": "fs",
  "settings": { "location": "/mount/backups/elasticsearch" }
}'

# Create snapshot
curl -X PUT "http://localhost:9200/_snapshot/backup_repo/snap_$(date +%F)?wait_for_completion=true"

# List snapshots
curl -s "http://localhost:9200/_snapshot/backup_repo/_all?pretty"

# Restore
curl -X POST "http://localhost:9200/_snapshot/backup_repo/snap_2024-01-15/_restore" -H 'Content-Type: application/json' -d '{
  "indices": "articles"
}'
```

---

## Admin Users (Elasticsearch security)

```bash
# Reset elastic password (elasticsearch-reset-password tool on node)
sudo /usr/share/elasticsearch/bin/elasticsearch-reset-password -u elastic

# Create role / user via API or Kibana Stack Management
curl -u elastic:pass -X POST "http://localhost:9200/_security/user/appuser" \
  -H 'Content-Type: application/json' -d '{
    "password": "secure_pass",
    "roles": ["viewer"],
    "full_name": "App User"
  }'
```

---

## Production Tips

- Always enable **security + TLS**; never expose 9200 publicly without auth
- Use SSH tunnels / private networks for remote curl/Kibana
- Prefer snapshots to S3/GCS repositories for durable backups
- Monitor `_cluster/health`, disk watermarks, and heap pressure
- Avoid force-killing nodes mid-write; drain shards first when possible
