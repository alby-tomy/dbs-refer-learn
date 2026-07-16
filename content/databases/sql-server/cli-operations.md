---
title: "CLI & Operations"
description: "sqlcmd, SSMS, remote access, service control, backup/restore, and admin commands for SQL Server."
difficulty: intermediate
tags: ["sql-server", "cli", "sqlcmd", "operations", "remote"]
order: 8
---

## Connecting with sqlcmd

```bash
# Windows Authentication (local)
sqlcmd -S localhost -E

# SQL Authentication
sqlcmd -S localhost -U sa -P "YourStrong!Passw0rd" -d master

# Named instance / port
sqlcmd -S localhost\SQLEXPRESS
sqlcmd -S tcp:localhost,1433 -U sa -P "..." -d mydb

# One-shot query
sqlcmd -S localhost -U sa -P "..." -Q "SELECT @@VERSION"

# Run script file
sqlcmd -S localhost -U sa -P "..." -i schema.sql -o output.txt
```

### Useful sqlcmd commands

| Command | Purpose |
|---------|---------|
| `:help` | Help |
| `GO` | Execute batch |
| `:r file.sql` | Run script |
| `:list` | List servers (some builds) |
| `EXIT` | Quit |

```sql
-- Inside a session
SELECT name FROM sys.databases;
USE mydb;
GO
SELECT TOP 10 * FROM dbo.Users;
GO
```

---

## Remote Access

```bash
# Remote host
sqlcmd -S db.example.com,1433 -U appuser -P "..." -d production

# Encrypt connection
sqlcmd -S db.example.com,1433 -U appuser -P "..." -N -C

# SSH tunnel (Linux/Windows OpenSSH)
ssh -L 14333:localhost:1433 user@bastion.example.com -N
sqlcmd -S 127.0.0.1,14333 -U appuser -P "..." -d production
```

### Enable remote connections (server)

```sql
-- Allow remote connections (SSMS: Server Properties → Connections)
EXEC sp_configure 'remote access', 1;
RECONFIGURE;
```

```powershell
# Windows Firewall — allow TCP 1433
New-NetFirewallRule -DisplayName "SQL Server" -Direction Inbound -Protocol TCP -LocalPort 1433 -Action Allow

# Enable TCP/IP in SQL Server Configuration Manager
# Restart SQL Server service after changing network protocols
```

---

## Service Management

```powershell
# Windows services
Start-Service MSSQLSERVER
Stop-Service MSSQLSERVER
Restart-Service MSSQLSERVER
Get-Service MSSQLSERVER*

# Named instance
Start-Service 'MSSQL$SQLEXPRESS'
```

```bash
# SQL Server on Linux
sudo systemctl start mssql-server
sudo systemctl stop mssql-server
sudo systemctl restart mssql-server
sudo systemctl status mssql-server
```

---

## Backup & Restore

```sql
-- Full backup
BACKUP DATABASE mydb
TO DISK = '/var/opt/mssql/backup/mydb.bak'
WITH INIT, COMPRESSION, STATS = 10;

-- Differential
BACKUP DATABASE mydb
TO DISK = '/var/opt/mssql/backup/mydb_diff.bak'
WITH DIFFERENTIAL;

-- Log backup (FULL recovery model)
BACKUP LOG mydb
TO DISK = '/var/opt/mssql/backup/mydb.trn';

-- Restore
RESTORE DATABASE mydb
FROM DISK = '/var/opt/mssql/backup/mydb.bak'
WITH REPLACE, RECOVERY;
```

```bash
# sqlcmd wrapper
sqlcmd -S localhost -U sa -P "..." -Q "BACKUP DATABASE mydb TO DISK='C:\Backup\mydb.bak'"
```

---

## Admin & Monitoring

```sql
-- Active sessions
SELECT session_id, login_name, host_name, status, command, blocking_session_id
FROM sys.dm_exec_requests r
JOIN sys.dm_exec_sessions s ON r.session_id = s.session_id;

-- Kill session
KILL 52;

-- Database sizes
EXEC sp_spaceused;
SELECT name, size * 8 / 1024 AS size_mb FROM sys.master_files;

-- Wait stats / performance
SELECT TOP 20 * FROM sys.dm_os_wait_stats ORDER BY wait_time_ms DESC;

-- Who is blocking whom
SELECT * FROM sys.dm_exec_requests WHERE blocking_session_id <> 0;
```

---

## Login & Permission Ops

```sql
CREATE LOGIN appuser WITH PASSWORD = 'Secure_Pass1!';
USE mydb;
CREATE USER appuser FOR LOGIN appuser;
ALTER ROLE db_datareader ADD MEMBER appuser;
ALTER ROLE db_datawriter ADD MEMBER appuser;
```

---

## Production Tips

- Prefer Windows Auth or Azure AD; rotate `sa` carefully or disable it
- Use Always Encrypted / TLS for remote connections
- Schedule full + differential + log backups to meet RPO
- Monitor blocking with `sys.dm_exec_requests`
- Restrict 1433 to private networks; use bastion/SSH or VPN
