#!/usr/bin/env bash
# Build a Linux-ready production bundle (for small servers that cannot run `next build`).
# Output: deploy-bundle/ with app/ + Dockerfile.runtime + docker-compose.yml + Caddyfile + ops.sh
set -euo pipefail
cd "$(dirname "$0")/.."
npx prisma generate
rm -rf .next && npx next build
B=deploy-bundle
rm -rf "$B" && mkdir -p "$B/app"
cp -r .next/standalone/. "$B/app/"
cp -r .next/static "$B/app/.next/static"
cp -r public "$B/app/public"
cp node_modules/.prisma/client/libquery_engine-debian-openssl-3.0.x.so.node "$B/app/node_modules/.prisma/client/"
rm -f "$B"/app/node_modules/.prisma/client/query_engine-windows.dll.node
rm -rf "$B/app/src" "$B/app/uploads"
cp deploy/server/Dockerfile.runtime deploy/server/docker-compose.yml deploy/Caddyfile deploy/ops.sh "$B/"
tar -czf jaidad-bundle.tgz -C "$B" .
echo "bundle: $(du -sh jaidad-bundle.tgz | cut -f1)"
