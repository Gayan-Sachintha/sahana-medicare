#!/bin/sh
# Used by the "backup" service in docker-compose: one backup at start, then every day at BACKUP_TIME (default 02:00).
set -u
BACKUP_TIME="${BACKUP_TIME:-02:00}"
/ops/backup.sh || echo "[backup] FAILED"
while true; do
  now=$(date +%s)
  next=$(date -d "$(date +%F) $BACKUP_TIME" +%s 2>/dev/null || date -D '%Y-%m-%d %H:%M' -d "$(date +%F) $BACKUP_TIME" +%s)
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  /ops/backup.sh || echo "[backup] FAILED"
done
