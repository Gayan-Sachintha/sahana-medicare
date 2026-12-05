#!/bin/sh
# Restore a backup made by backup.sh.
#   ./restore.sh /backups/daily/sahana_2026-12-05_0200.dump            -> restores into a NEW database sahana_restore (safe test)
#   ./restore.sh /backups/daily/sahana_2026-12-05_0200.dump sahana     -> replaces the live database (stop the API first!)
set -eu
file="${1:?Give the .dump file to restore}"
target="${2:-sahana_restore}"

if [ -f "$file.sha256" ]; then sha256sum -c "$file.sha256" || { echo "Checksum does not match, file is damaged"; exit 1; }; fi
if [ "$target" = "${PGDATABASE:-sahana}" ]; then
  printf 'This REPLACES all data in "%s". Type the database name to continue: ' "$target"
  read -r answer
  [ "$answer" = "$target" ] || { echo "Cancelled"; exit 1; }
fi
psql --dbname=postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$target\" WITH (FORCE);" -c "CREATE DATABASE \"$target\";"
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$target" "$file"
echo "Restored into $target:"
psql --dbname="$target" -At -c 'SELECT (SELECT count(*) FROM "Patient") AS patients, (SELECT count(*) FROM "Appointment") AS appointments, (SELECT count(*) FROM "Payment") AS payments;'
