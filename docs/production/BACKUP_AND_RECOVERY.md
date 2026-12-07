# OPTICA — Backup & Recovery Strategy

## 1. PostgreSQL Backup Strategy
- **Engine**: PostgreSQL 18 (`pg_dump` / `psql`).
- **Full Daily Backup**:
  ```powershell
  pg_dump -h <host> -p 5432 -U <backup_user> -Fc -d Optica -f optica_full_YYYYMMDD.dump
  ```
- **Retention**: 7 daily, 4 weekly, 12 monthly encrypted backups stored off-host.

## 2. Restore Procedure & Verification
1. Create a clean target database (`CREATE DATABASE optica_restore;`).
2. Restore using `pg_restore` (custom format) or `psql -f` (plain SQL).
3. Run `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';` and verify expected table count (`135`).
4. Run `pnpm --filter api prisma migrate status` against the restored database.

## 3. Phase 13 Verified Restore Test
- **Source**: `Optica_test`
- **Target**: Disposable database `optica_backup_verify` (dropped immediately after verification)
- **Result**: `pg_dump.exe` (PostgreSQL 18) dumped schema + data cleanly; `psql.exe` restored **135** public tables with zero errors. Neither `Optica` nor `Optica_test` was modified.

## 4. Redis Considerations
- `docker-compose.yml` configures Redis 7 with `--appendonly yes` (`AOF` persistence) on `optica_redis_data`.
- Notification schedules and retries are persisted in PostgreSQL (`notification_schedules`, `notifications`), so Redis loss does not lose scheduled reminders.
