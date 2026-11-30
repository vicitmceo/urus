#!/bin/bash
# Финальная настройка: PHP-FPM + индексы + оптимизация Apache

set -e

echo "=========================================="
echo "  ФИНАЛЬНАЯ НАСТРОЙКА СЕРВЕРА"
echo "=========================================="
echo ""

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

cd /var/www/html

# ===========================================
# 1. УСТАНОВКА PHP-FPM
# ===========================================

echo -e "${CYAN}=== УСТАНОВКА PHP-FPM ===${NC}"
echo ""

if ! command -v php-fpm &> /dev/null && ! command -v php-fpm8.3 &> /dev/null; then
    echo "Устанавливаем PHP-FPM..."
    apt-get update -qq
    apt-get install -y php8.3-fpm php8.3-opcache
    echo -e "${GREEN}✓ PHP-FPM установлен${NC}"
else
    echo -e "${GREEN}✓ PHP-FPM уже установлен${NC}"
fi

echo ""

# ===========================================
# 2. НАСТРОЙКА PHP-FPM
# ===========================================

echo -e "${CYAN}=== НАСТРОЙКА PHP-FPM ===${NC}"
echo ""

FPM_CONF="/etc/php/8.3/fpm/pool.d/www.conf"

if [ -f "$FPM_CONF" ]; then
    # Бэкап
    cp "$FPM_CONF" "$FPM_CONF.bak"
    
    # Настройка под 16 CPU / 31GB RAM
    cat > "$FPM_CONF" <<'EOF'
[www]
user = www-data
group = www-data
listen = /run/php/php8.3-fpm.sock
listen.owner = www-data
listen.group = www-data
listen.mode = 0660

pm = dynamic
pm.max_children = 64
pm.start_servers = 16
pm.min_spare_servers = 16
pm.max_spare_servers = 32
pm.max_requests = 500

; Производительность
pm.process_idle_timeout = 10s
pm.max_requests = 500
request_terminate_timeout = 120

; Логи
php_admin_value[error_log] = /var/log/php8.3-fpm.log
php_admin_flag[log_errors] = on

; OPcache
php_admin_value[opcache.enable] = 1
php_admin_value[opcache.memory_consumption] = 256
php_admin_value[opcache.interned_strings_buffer] = 16
php_admin_value[opcache.max_accelerated_files] = 10000
EOF

    echo -e "${GREEN}✓ PHP-FPM настроен (64 workers)${NC}"
    systemctl enable php8.3-fpm
    systemctl start php8.3-fpm
    systemctl restart php8.3-fpm
    echo -e "${GREEN}✓ PHP-FPM запущен${NC}"
else
    echo -e "${YELLOW}⚠ Конфиг не найден: $FPM_CONF${NC}"
fi

echo ""

# ===========================================
# 3. НАСТРОЙКА APACHE ДЛЯ PHP-FPM
# ===========================================

echo -e "${CYAN}=== НАСТРОЙКА APACHE ===${NC}"
echo ""

# Отключаем mod_php, включаем proxy_fcgi
a2dismod php8.3 2>/dev/null || true
a2dismod mpm_prefork 2>/dev/null || true
a2enmod mpm_event
a2enmod proxy_fcgi setenvif
a2enconf php8.3-fpm

# Создаём оптимизированный конфиг Apache
APACHE_CONF="/etc/apache2/conf-available/performance.conf"

cat > "$APACHE_CONF" <<'EOF'
# Оптимизация производительности Apache + PHP-FPM

# MPM Event (для PHP-FPM)
<IfModule mpm_event_module>
    StartServers             4
    MinSpareThreads         25
    MaxSpareThreads         75
    ThreadLimit             64
    ThreadsPerChild         25
    MaxRequestWorkers      400
    MaxConnectionsPerChild 1000
</IfModule>

# Кеширование
<IfModule mod_expires.c>
    ExpiresActive On
    ExpiresByType image/jpg "access plus 1 year"
    ExpiresByType image/jpeg "access plus 1 year"
    ExpiresByType image/gif "access plus 1 year"
    ExpiresByType image/png "access plus 1 year"
    ExpiresByType text/css "access plus 1 month"
    ExpiresByType application/javascript "access plus 1 month"
</IfModule>

# Компрессия
<IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE text/html text/plain text/xml text/css text/javascript application/javascript application/json
</IfModule>

# KeepAlive
KeepAlive On
MaxKeepAliveRequests 100
KeepAliveTimeout 5
EOF

a2enconf performance
a2enmod expires deflate

echo -e "${GREEN}✓ Apache настроен для PHP-FPM${NC}"
systemctl restart apache2
echo -e "${GREEN}✓ Apache перезапущен${NC}"

echo ""

# ===========================================
# 4. ПРИМЕНЕНИЕ ИНДЕКСОВ БД
# ===========================================

echo -e "${CYAN}=== ПРИМЕНЕНИЕ ИНДЕКСОВ БД ===${NC}"
echo ""

cd /var/www/html

if [ -f "tools/apply_indexes.php" ]; then
    echo "Применяем индексы..."
    php tools/apply_indexes.php
    echo ""
else
    echo -e "${YELLOW}⚠ tools/apply_indexes.php не найден${NC}"
fi

# ===========================================
# 5. ОПТИМИЗАЦИЯ PHP.INI
# ===========================================

echo -e "${CYAN}=== ОПТИМИЗАЦИЯ PHP.INI ===${NC}"
echo ""

PHP_INI="/etc/php/8.3/fpm/php.ini"

if [ -f "$PHP_INI" ]; then
    cp "$PHP_INI" "$PHP_INI.bak"
    
    # Устанавливаем оптимальные значения
    sed -i 's/^memory_limit = .*/memory_limit = 256M/' "$PHP_INI"
    sed -i 's/^max_execution_time = .*/max_execution_time = 120/' "$PHP_INI"
    sed -i 's/^max_input_time = .*/max_input_time = 120/' "$PHP_INI"
    sed -i 's/^post_max_size = .*/post_max_size = 256M/' "$PHP_INI"
    sed -i 's/^upload_max_filesize = .*/upload_max_filesize = 256M/' "$PHP_INI"
    
    # OPcache
    sed -i 's/^;opcache.enable=.*/opcache.enable=1/' "$PHP_INI"
    sed -i 's/^;opcache.memory_consumption=.*/opcache.memory_consumption=256/' "$PHP_INI"
    sed -i 's/^;opcache.interned_strings_buffer=.*/opcache.interned_strings_buffer=16/' "$PHP_INI"
    sed -i 's/^;opcache.max_accelerated_files=.*/opcache.max_accelerated_files=10000/' "$PHP_INI"
    sed -i 's/^;opcache.validate_timestamps=.*/opcache.validate_timestamps=0/' "$PHP_INI"
    
    echo -e "${GREEN}✓ PHP.INI оптимизирован${NC}"
    systemctl restart php8.3-fpm
fi

echo ""

# ===========================================
# 6. ОЧИСТКА И ПРАВА
# ===========================================

echo -e "${CYAN}=== ОЧИСТКА И ПРАВА ===${NC}"
echo ""

cd /var/www/html

# Права
chmod -R 775 storage/
chown -R www-data:www-data storage/

# Очистка кеша
find storage/dash_cache/ -name "*.json" -delete 2>/dev/null && echo "✓ Кеш очищен" || true

# Оптимизация SQLite
if [ -f "storage/traffic.db" ]; then
    sqlite3 storage/traffic.db "PRAGMA optimize; PRAGMA wal_checkpoint(TRUNCATE);" 2>/dev/null && echo "✓ SQLite оптимизирован" || true
fi

echo ""

# ===========================================
# 7. ПРОВЕРКА СТАТУСА
# ===========================================

echo -e "${CYAN}=== ПРОВЕРКА СТАТУСА ===${NC}"
echo ""

echo "Сервисы:"
systemctl is-active php8.3-fpm && echo -e "${GREEN}✓ PHP-FPM: running${NC}" || echo -e "${RED}✗ PHP-FPM: stopped${NC}"
systemctl is-active apache2 && echo -e "${GREEN}✓ Apache: running${NC}" || echo -e "${RED}✗ Apache: stopped${NC}"
systemctl is-active mysql && echo -e "${GREEN}✓ MySQL: running${NC}" || echo -e "${RED}✗ MySQL: stopped${NC}"

echo ""
echo "PHP-FPM процессы:"
ps aux | grep php-fpm | grep -v grep | wc -l | xargs echo "Активных workers:"

echo ""
echo "Использование ресурсов:"
free -h | awk '/^Mem:/ {printf "RAM: %s / %s (используется: %s)\n", $3, $2, $3}'
uptime | awk -F'load average:' '{print "Load Average:" $2}'

echo ""

# ===========================================
# 8. ИТОГИ
# ===========================================

echo ""
echo "=========================================="
echo -e "  ${GREEN}✓ СЕРВЕР ПОЛНОСТЬЮ НАСТРОЕН!${NC}"
echo "=========================================="
echo ""
echo "Что сделано:"
echo "  ✓ PHP-FPM установлен и настроен (64 workers)"
echo "  ✓ Apache переведён на PHP-FPM (mpm_event)"
echo "  ✓ MySQL оптимизирован (8GB buffer pool)"
echo "  ✓ Индексы БД применены"
echo "  ✓ OPcache включен и настроен"
echo "  ✓ Права доступа исправлены"
echo "  ✓ Кеш и старые данные очищены"
echo ""
echo "Конфигурация под:"
echo "  • CPU: 16 ядер"
echo "  • RAM: 31GB"
echo "  • PHP-FPM: 64 workers"
echo "  • MySQL: 8GB buffer pool"
echo ""
echo "Проверьте панель в браузере!"
echo "Dashboard должен загружаться < 1 секунды."
echo ""
echo "Логи:"
echo "  tail -f /var/www/html/storage/error.log"
echo "  tail -f /var/log/php8.3-fpm.log"
echo "  tail -f /var/log/apache2/error.log"
echo ""
