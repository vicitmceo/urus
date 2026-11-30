#!/bin/bash
set -euo pipefail

# MariaDB/MySQL + php-mysql for CFMD panel
# Run as root:  bash deploy/install-mysql.sh

MYSQL_DB="cfmd"
MYSQL_USER="cfmd"
MYSQL_PASS=$(openssl rand -hex 16)

echo "=== Installing MariaDB + php-mysql ==="
apt-get update -qq
apt-get install -y mariadb-server mariadb-client php-mysql php-pdo

echo "=== Starting MariaDB ==="
systemctl enable --now mariadb 2>/dev/null || systemctl enable --now mysql 2>/dev/null || true

echo "=== Raising max_connections ==="
CNF=""
if [ -d /etc/mysql/mariadb.conf.d ]; then
    CNF=/etc/mysql/mariadb.conf.d/99-cfmd-connections.cnf
elif [ -d /etc/mysql/mysql.conf.d ]; then
    CNF=/etc/mysql/mysql.conf.d/99-cfmd-connections.cnf
else
    CNF=/etc/mysql/conf.d/99-cfmd-connections.cnf
fi
cat > "$CNF" <<'EOF'
[mysqld]
max_connections = 2000
thread_cache_size = 128
wait_timeout = 60
interactive_timeout = 60
max_allowed_packet = 64M
EOF
mysql --protocol=socket -uroot -e "SET GLOBAL max_connections = 2000; SET GLOBAL wait_timeout = 60; SET GLOBAL interactive_timeout = 60;" 2>/dev/null || true

echo "=== Creating database and user ==="
mysql --protocol=socket -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${MYSQL_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${MYSQL_USER}'@'127.0.0.1' IDENTIFIED BY '${MYSQL_PASS}';
CREATE USER IF NOT EXISTS '${MYSQL_USER}'@'localhost' IDENTIFIED BY '${MYSQL_PASS}';
GRANT ALL PRIVILEGES ON \`${MYSQL_DB}\`.* TO '${MYSQL_USER}'@'127.0.0.1';
GRANT ALL PRIVILEGES ON \`${MYSQL_DB}\`.* TO '${MYSQL_USER}'@'localhost';
FLUSH PRIVILEGES;
SQL

echo "=== Restarting PHP / Apache ==="
systemctl restart php*-fpm 2>/dev/null || true
apachectl graceful 2>/dev/null || systemctl reload apache2 2>/dev/null || true

echo ""
echo "============================================"
echo " MySQL ready"
echo "============================================"
echo ""
echo " In config.php set:"
echo ""
echo "  define('DB_DRIVER', 'mysql');"
echo "  define('MYSQL_HOST', '127.0.0.1');"
echo "  define('MYSQL_PORT', 3306);"
echo "  define('MYSQL_DB',   '${MYSQL_DB}');"
echo "  define('MYSQL_USER', '${MYSQL_USER}');"
echo "  define('MYSQL_PASS', '${MYSQL_PASS}');"
echo ""
echo " Then copy SQLite data:"
echo "  php deploy/migrate-sqlite-to-mysql.php"
echo ""
echo " Keep DB_DRIVER=sqlite until migrate finishes,"
echo " then switch to mysql."
echo "============================================"
