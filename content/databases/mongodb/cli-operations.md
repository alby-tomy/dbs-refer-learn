---
title: "CLI & Operations"
description: "mongosh shell, remote access, service control, backup/restore, and admin commands for MongoDB."
difficulty: intermediate
tags: ["mongodb", "cli", "mongosh", "operations", "remote"]
order: 9
---

## Connecting with mongosh

```bash
# Local default
mongosh
mongosh "mongodb://localhost:27017"

# With auth and database
mongosh "mongodb://admin:password@localhost:27017/mydb?authSource=admin"

# Replica set
mongosh "mongodb://host1:27017,host2:27017,host3:27017/mydb?replicaSet=rs0"

# One-shot evaluation
mongosh --eval "db.stats()" mydb

# Run script file
mongosh mydb --file scripts/migrate.js
```

### Useful mongosh helpers

| Command | Purpose |
|---------|---------|
| `show dbs` | List databases |
| `use mydb` | Switch database |
| `show collections` | List collections |
| `db.stats()` | DB stats |
| `db.users.find().limit(5)` | Query sample |
| `db.users.getIndexes()` | List indexes |
| `db.currentOp()` | Active operations |
| `exit` | Quit |

---

## Remote Access

```bash
# Direct remote
mongosh "mongodb://appuser:pass@db.example.com:27017/mydb?authSource=admin"

# TLS / SSL
mongosh "mongodb://appuser:pass@db.example.com:27017/mydb?tls=true&authSource=admin"

# SSH tunnel
ssh -L 27018:localhost:27017 user@bastion.example.com -N
mongosh "mongodb://localhost:27018/mydb?authSource=admin"
```

### Server-side bind & auth

```yaml
# mongod.conf
net:
  port: 27017
  bindIp: 0.0.0.0          # or specific IPs
security:
  authorization: enabled
```

```bash
sudo systemctl restart mongod
```

---

## Service Management

```bash
# systemd
sudo systemctl start mongod
sudo systemctl stop mongod
sudo systemctl restart mongod
sudo systemctl status mongod

# macOS Homebrew
brew services start mongodb-community
brew services stop mongodb-community

# Manual
mongod --config /etc/mongod.conf
```

---

## Backup & Restore

```bash
# Logical dump (mongodump / mongorestore)
mongodump --uri="mongodb://admin:pass@localhost:27017" --out=/backup/dump
mongodump --db=mydb --collection=users --out=/backup/users

# Restore
mongorestore --uri="mongodb://admin:pass@localhost:27017" /backup/dump
mongorestore --db=mydb --collection=users /backup/users/mydb/users.bson

# Export / import JSON / CSV
mongoexport --db=mydb --collection=users --out=users.json
mongoimport --db=mydb --collection=users --file=users.json --jsonArray

# Atlas: use Atlas UI / Continuous Backup / snapshot restore
```

---

## Admin & Monitoring

```javascript
// Inside mongosh
db.serverStatus()
db.currentOp({ "active": true })
db.killOp(opId)

// Database / collection sizes
db.stats()
db.users.stats()
db.users.totalIndexSize()

// Replica set status
rs.status()
rs.conf()
rs.printSecondaryReplicationInfo()

// Shard status (sharded cluster)
sh.status()
```

```bash
# Compact / repair (use carefully)
mongosh --eval 'db.runCommand({ compact: "users" })' mydb
```

---

## User & Role Ops

```javascript
use admin
db.createUser({
  user: "appuser",
  pwd: "secure_pass",
  roles: [
    { role: "readWrite", db: "mydb" },
    { role: "read", db: "reporting" }
  ]
})

db.updateUser("appuser", { pwd: "new_pass" })
db.dropUser("appuser")
db.getUsers()
```

---

## Production Tips

- Always enable **authentication** and bind to private IPs only
- Use SSH tunnels or VPC peering for remote access
- Prefer `mongodump` with `--oplog` for consistent replica set backups
- Monitor `db.currentOp()` for long-running queries and locks
- Use connection strings with `retryWrites=true` and replica set discovery
