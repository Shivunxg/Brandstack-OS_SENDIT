#!/usr/bin/env bash
# BrandStack — local database setup
# Run once after PostgreSQL is installed via Homebrew.
set -e

echo "==> Checking PostgreSQL..."
PG_BIN=""
for path in \
  "/usr/local/opt/postgresql@16/bin" \
  "/opt/homebrew/opt/postgresql@16/bin" \
  "/usr/local/opt/postgresql@14/bin" \
  "/opt/homebrew/opt/postgresql@14/bin"; do
  if [ -f "$path/psql" ]; then
    PG_BIN="$path"
    break
  fi
done

if [ -z "$PG_BIN" ]; then
  echo "ERROR: psql not found. Install first:"
  echo "  brew install postgresql@16"
  exit 1
fi

echo "    Using: $PG_BIN"
export PATH="$PG_BIN:$PATH"

# Start PostgreSQL if not already running
if ! pg_isready -q 2>/dev/null; then
  echo "==> Starting PostgreSQL..."
  pg_ctl -D "/usr/local/var/postgresql@16" start 2>/dev/null \
    || pg_ctl -D "/opt/homebrew/var/postgresql@16" start 2>/dev/null \
    || brew services start postgresql@16
  sleep 2
fi

# Create user + database
echo "==> Creating database..."
psql postgres -tc "SELECT 1 FROM pg_user WHERE usename='brandstack'" | grep -q 1 || \
  psql postgres -c "CREATE USER brandstack WITH PASSWORD 'password';"

psql postgres -tc "SELECT 1 FROM pg_database WHERE datname='brandstack_dev'" | grep -q 1 || \
  psql postgres -c "CREATE DATABASE brandstack_dev OWNER brandstack;"

# Run Prisma migration
echo "==> Pushing Prisma schema..."
cd "$(dirname "$0")"
DATABASE_URL="postgresql://brandstack:password@localhost:5432/brandstack_dev" \
  corepack pnpm db:push

# Seed initial data (admin user, pincode risk data)
echo "==> Seeding database..."
DATABASE_URL="postgresql://brandstack:password@localhost:5432/brandstack_dev" \
  corepack pnpm --filter @brandstack/db db:seed

echo ""
echo "==> Done! Now restart the API:"
echo "    kill \$(lsof -ti:4000) && corepack pnpm --filter @brandstack/api dev"
