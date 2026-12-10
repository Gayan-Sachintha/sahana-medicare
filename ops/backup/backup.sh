#!/bin/sh
# Sahana Medicare database backup.
# Makes a compressed pg_dump, checks that it can be read back, and keeps:
#   14 daily, 8 weekly (Sunday) and 12 monthly (1st of month) copies.
# Uses the standard PG* variables (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE).
# Optional: BACKUP_COPY_CMD is run with the file path as $1 to copy it off this machine
# (for example to Google Drive with rclone). A backup on the same disk as the database is not enough.
set -eu
# backups hold patient data: only the owner may read them
umask 077

BACKUP_DIR="${BACKUP_DIR:-/backups}"
KEEP_DAILY="${KEEP_DAILY:-14}"
KEEP_WEEKLY="${KEEP_WEEKLY:-8}"
KEEP_MONTHLY="${KEEP_MONTHLY:-12}"
DB="${PGDATABASE:-sahana}"

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" "$BACKUP_DIR/monthly"
stamp=$(date +%Y-%m-%d_%H%M)
file="$BACKUP_DIR/daily/${DB}_${stamp}.dump"
tmp="$file.part"

echo "[backup] $(date '+%F %T') dumping $DB ..."
pg_dump --format=custom --compress=9 --no-owner --no-privileges --dbname="$DB" --file="$tmp"

# integrity check: the archive must list its contents without errors and contain the main tables
pg_restore --list "$tmp" > "$tmp.toc"
for t in Appointment Patient Payment User; do
  grep -q "TABLE DATA public \"\?$t\"\? " "$tmp.toc" || { echo "[backup] ERROR: table $t missing from dump"; rm -f "$tmp" "$tmp.toc"; exit 1; }
done
rm -f "$tmp.toc"
mv "$tmp" "$file"
sha256sum "$file" > "$file.sha256"
echo "[backup] ok: $file ($(du -h "$file" | cut -f1))"

[ "$(date +%u)" = "7" ] && cp "$file" "$file.sha256" "$BACKUP_DIR/weekly/"
[ "$(date +%d)" = "01" ] && cp "$file" "$file.sha256" "$BACKUP_DIR/monthly/"

prune() { # keep the newest N dumps in a folder
  ls -1t "$1"/*.dump 2>/dev/null | tail -n +"$(($2 + 1))" | while read -r old; do rm -f "$old" "$old.sha256"; echo "[backup] removed old $old"; done
}
prune "$BACKUP_DIR/daily" "$KEEP_DAILY"
prune "$BACKUP_DIR/weekly" "$KEEP_WEEKLY"
prune "$BACKUP_DIR/monthly" "$KEEP_MONTHLY"

if [ -n "${BACKUP_COPY_CMD:-}" ]; then
  sh -c "$BACKUP_COPY_CMD \"\$1\"" _ "$file" && echo "[backup] copied off-site" || echo "[backup] WARNING: off-site copy failed"
fi
date '+%F %T' > "$BACKUP_DIR/last_success"
