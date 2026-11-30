#!/bin/bash
set -euo pipefail

# ─── PostgreSQL install + database setup for CFMD panel ─────────────────────
# Run as root on Ubuntu/Debian:  bash deploy/install-postgres.sh

PG_DB="cfmd_db"
PG_USER="cfmd"
PG_PASS=$(openssl rand -hex 16)

echo "=== Installing PostgreSQL + php-pgsql ==="
apt-get update -qq
apt-get install -y postgresql postgresql-contrib php-pgsql

echo "=== Starting PostgreSQL ==="
systemctl enable --now postgresql

echo "=== Creating database and user ==="
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${PG_USER}') THEN
    CREATE ROLE ${PG_USER} LOGIN PASSWORD '${PG_PASS}';
  END IF;
END\$\$;

SELECT 'CREATE DATABASE ${PG_DB} OWNER ${PG_USER}'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${PG_DB}')\gexec

GRANT ALL PRIVILEGES ON DATABASE ${PG_DB} TO ${PG_USER};
SQL

echo "=== Restarting PHP-FPM (if present) ==="
systemctl restart php*-fpm 2>/dev/null || true
apachectl graceful 2>/dev/null || true

echo ""
echo "============================================"
echo " PostgreSQL ready!"
echo "============================================"
echo ""
echo " Add these to config.php:"
echo ""
echo "  define('DB_DRIVER', 'pgsql');"
echo "  define('PG_HOST', '127.0.0.1');"
echo "  define('PG_PORT', 5432);"
echo "  define('PG_DB',   '${PG_DB}');"
echo "  define('PG_USER', '${PG_USER}');"
echo "  define('PG_PASS', '${PG_PASS}');"
echo ""
echo " Then run:  php deploy/migrate-sqlite-to-pg.php"
echo "============================================"
