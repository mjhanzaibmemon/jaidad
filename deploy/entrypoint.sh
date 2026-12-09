#!/bin/sh
set -e
echo "[jaidad] applying database migrations..."
prisma migrate deploy --schema ./prisma/schema.prisma
echo "[jaidad] starting server on :${PORT:-3000}"
exec node server.js
