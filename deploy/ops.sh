#!/bin/sh
# Runs inside the "ops" container (postgres:16-alpine):
#  - 02:00 Asia/Karachi: pg_dump backup to /backups (kept 14 days)
#  - 06:00 Asia/Karachi: call /api/cron/daily (holds, reminders, rent & maintenance bills, follow-up sequences)
# Times are UTC in crontab: 21:00 UTC = 02:00 PKT, 01:00 UTC = 06:00 PKT.
set -e
mkdir -p /backups
cat > /etc/crontabs/root <<EOF
0 21 * * * pg_dump --format=custom --file=/backups/jaidad-\$(date +\%Y\%m\%d-\%H\%M).dump && find /backups -name 'jaidad-*.dump' -mtime +14 -delete
0 1 * * * wget -q -O - --header="Authorization: Bearer ${CRON_SECRET}" http://app:3000/api/cron/daily > /backups/last-cron.json 2>&1
EOF
echo "[ops] cron installed"; cat /etc/crontabs/root | sed 's/Bearer [^"]*/Bearer ***/'
# one backup right away so a fresh server is never without one
pg_dump --format=custom --file=/backups/jaidad-initial-$(date +%Y%m%d-%H%M).dump || echo "[ops] initial backup failed (db empty?)"
exec crond -f -l 8
