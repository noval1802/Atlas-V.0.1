#!/bin/sh
# Restore an ATLAS dump into a database. DESTRUCTIVE for the target: existing
# objects are dropped first (--clean). Restore into a scratch database first
# when checking a backup.
#
#   ops/backup/restore.sh <file.dump> <target-database-url>
#
# From the compose stack (the dump volume is mounted at /backups). Stop the app
# first so it holds no locks, and override the entrypoint, which otherwise runs
# the backup loop:
#   docker compose stop atlas
#   docker compose run --rm --entrypoint sh atlas-backup /ops/restore.sh /backups/atlas-<stamp>.dump \
#     "postgresql://atlas:$ATLAS_POSTGRES_PASSWORD@atlas-postgres:5432/atlas_ops"
set -eu

if [ $# -ne 2 ]; then
  echo "usage: $0 <file.dump> <target-database-url>" >&2
  exit 2
fi
dump="$1"
target="$2"
[ -f "$dump" ] || { echo "no such dump: $dump" >&2; exit 2; }

pg_restore --list "$dump" >/dev/null   # refuse a truncated or foreign file before touching the target
# One transaction: a failure halfway rolls back to the old data instead of leaving dropped tables.
pg_restore --clean --if-exists --no-owner --exit-on-error --single-transaction --dbname="$target" "$dump"
echo "[restore] $(date -u +%FT%TZ) restored $dump"
