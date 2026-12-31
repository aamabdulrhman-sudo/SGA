#!/bin/sh
set -e

DB_FILE="${DATABASE_URL#file:}"
DATA_DIR="$(dirname "$DB_FILE")"

echo "▶ SGA Platform — database: ${DB_FILE:-unknown}"

mkdir -p "$DATA_DIR" "$DATA_DIR/backups" /app/data/storage /app/public/uploads

# 1) Ensure strong JWT_SECRET exists (auto-generate persistent 64-hex key if unset or weak default)
SECRET_FILE="$DATA_DIR/.jwt_secret"
if [ -z "$JWT_SECRET" ] || [ "$JWT_SECRET" = "sga-change-me-in-production-9f2c8d4a" ] || [ "$JWT_SECRET" = "ga-platform-dev-secret" ]; then
  if [ ! -f "$SECRET_FILE" ]; then
    echo "▶ Generating persistent cryptographic JWT secret..."
    node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" > "$SECRET_FILE"
    chmod 600 "$SECRET_FILE"
  fi
  export JWT_SECRET="$(cat "$SECRET_FILE")"
fi

# 2) Automatic pre-boot database backup (keep last 7 backups)
if [ -f "$DB_FILE" ]; then
  TS="$(date +%Y%m%d-%H%M%S)"
  cp "$DB_FILE" "$DATA_DIR/backups/sga-${TS}.db" 2>/dev/null || true
  ls -1t "$DATA_DIR/backups"/sga-*.db 2>/dev/null | tail -n +8 | xargs -r rm -f || true
  echo "▶ Pre-boot DB backup created in $DATA_DIR/backups/sga-${TS}.db"
fi

# 3) Apply schema safely (NO --accept-data-loss in production)
echo "▶ Applying database schema safely..."
npx prisma db push --skip-generate

# 4) Start server
echo "▶ Starting Next.js on 0.0.0.0:${PORT}..."
exec npx next start -p "${PORT}" -H 0.0.0.0
