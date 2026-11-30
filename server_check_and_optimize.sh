#!/bin/bash
# Скрипт диагностики и оптимизации сервера под панель управления

set -e

echo "=========================================="
echo "  ДИАГНОСТИКА И ОПТИМИЗАЦИЯ СЕРВЕРА"
echo "=========================================="
echo ""

# Цвета
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

# ===========================================
# 1. СБОР ИНФОРМАЦИИ О СИСТЕМЕ
# ===========================================

echo -e "${CYAN}=== ИНФОРМАЦИЯ О СИСТЕМЕ ===${NC}"
echo ""

# ОС
OS_INFO=$(cat /etc/os-release | grep PRETTY_NAME | cut -d= -f2 | tr -d '"')
echo "ОС: $OS_INFO"

# CPU
CPU_COUNT=$(nproc)
CPU_MODEL=$(grep "model name" /proc/cpuinfo | head -n1 | cut -d: -f2 | xargs)
echo "CPU: $CPU_MODEL"
echo "Ядер: $CPU_COUNT"

# RAM
RAM_TOTAL=$(free -h | awk '/^Mem:/ {print $2}')
RAM_USED=$(free -h | awk '/^Mem:/ {print $3}')
RAM_FREE=$(free -h | awk '/^Mem:/ {print $4}')
RAM_TOTAL_MB=$(free -m | awk '/^Mem:/ {print $2}')
echo "RAM: $RAM_TOTAL (используется: $RAM_USED, свободно: $RAM_FREE)"

# Диск
DISK_TOTAL=$(df -h / | awk 'NR==2 {print $2}')
DISK_USED=$(df -h / | awk 'NR==2 {print $3}')
DISK_FREE=$(df -h / | awk 'NR==2 {print $4}')
echo "Диск: $DISK_TOTAL (используется: $DISK_USED, свободно: $DISK_FREE)"

# Load Average
LOAD=$(uptime | awk -F'load average:' '{print $2}')
echo "Load Average:$LOAD"

echo ""

# ===========================================
# 2. ПРОВЕРКА УСТАНОВЛЕННОГО ПО
# ===========================================

echo -e "${CYAN}=== УСТАНОВЛЕННОЕ ПО ===${NC}"
echo ""

# PHP
if command -v php &> /dev/null; then
    PHP_VERSION=$(php -r 'echo PHP_VERSION;')
    PHP_BINARY=$(which php)
    echo -e "${GREEN}✓ PHP: $PHP_VERSION${NC} ($PHP_BINARY)"
    
    # Проверка расширений
    echo "  Расширения PHP:"
    for ext in pdo pdo_mysql pdo_sqlite mbstring json curl opcache; do
        if php -m | grep -q "^$ext$"; then
            echo -e "    ${GREEN}✓ $ext${NC}"
        else
            echo -e "    ${YELLOW}⚠ $ext не найден${NC}"
        fi
    done
else
    echo -e "${RED}✗ PHP не найден${NC}"
fi
echo ""

# PHP-FPM
if command -v php-fpm &> /dev/null || command -v php-fpm7.4 &> /dev/null || command -v php-fpm8.1 &> /dev/null; then
    FPM_VERSION=$(php-fpm -v 2>/dev/null | head -n1 || php-fpm7.4 -v 2>/dev/null | head -n1 || php-fpm8.1 -v 2>/dev/null | head -n1)
    echo -e "${GREEN}✓ PHP-FPM установлен${NC}"
    echo "  $FPM_VERSION"
    
    # Найти конфиг
    FPM_CONF=$(find /etc/php* -name "www.conf" 2>/dev/null | head -n1)
    if [ -n "$FPM_CONF" ]; then
        echo "  Конфиг: $FPM_CONF"
        PM_MAX=$(grep "^pm.max_children" "$FPM_CONF" | awk '{print $3}' 2>/dev/null || echo "не найден")
        PM_START=$(grep "^pm.start_servers" "$FPM_CONF" | awk '{print $3}' 2>/dev/null || echo "не найден")
        echo "  pm.max_children = $PM_MAX"
        echo "  pm.start_servers = $PM_START"
    fi
else
    echo -e "${YELLOW}⚠ PHP-FPM не найден${NC}"
fi
echo ""

# Веб-сервер
if systemctl is-active --quiet nginx; then
    NGINX_VERSION=$(nginx -v 2>&1 | cut -d/ -f2)
    echo -e "${GREEN}✓ Nginx: $NGINX_VERSION${NC}"
    WEBSERVER="nginx"
elif systemctl is-active --quiet apache2; then
    APACHE_VERSION=$(apache2 -v | head -n1 | cut -d/ -f2 | cut -d' ' -f1)
    echo -e "${GREEN}✓ Apache: $APACHE_VERSION${NC}"
    WEBSERVER="apache2"
else
    echo -e "${YELLOW}⚠ Веб-сервер не найден или не запущен${NC}"
    WEBSERVER="unknown"
fi
echo ""

# База данных
if command -v mysql &> /dev/null; then
    DB_VERSION=$(mysql --version | awk '{print $3}' | tr -d ',')
    echo -e "${GREEN}✓ MySQL/MariaDB: $DB_VERSION${NC}"
    DB_TYPE="mysql"
elif command -v mariadb &> /dev/null; then
    DB_VERSION=$(mariadb --version | awk '{print $3}' | tr -d ',')
    echo -e "${GREEN}✓ MariaDB: $DB_VERSION${NC}"
    DB_TYPE="mariadb"
else
    echo -e "${YELLOW}⚠ MySQL не найден, используется SQLite${NC}"
    DB_TYPE="sqlite"
fi

if [ "$DB_TYPE" != "sqlite" ] && [ -f "storage/traffic.db" ]; then
    echo -e "${YELLOW}  Внимание: Найден файл traffic.db, но MySQL установлен${NC}"
fi

echo ""

# ===========================================
# 3. ПРОВЕРКА ПРОЕКТА
# ===========================================

echo -e "${CYAN}=== ПРОВЕРКА ПРОЕКТА ===${NC}"
echo ""

# Найти путь к проекту
if [ -d "/var/www/html" ] && [ -f "/var/www/html/app/config.php" ]; then
    PROJECT_PATH="/var/www/html"
elif [ -d "/home/panel" ] && [ -f "/home/panel/app/config.php" ]; then
    PROJECT_PATH="/home/panel"
else
    echo -e "${RED}✗ Проект не найден!${NC}"
    exit 1
fi

cd "$PROJECT_PATH"
echo "Путь к проекту: $PROJECT_PATH"

# Размер БД
if [ -f "storage/traffic.db" ]; then
    DB_SIZE=$(du -h storage/traffic.db | cut -f1)
    DB_SIZE_MB=$(du -m storage/traffic.db | cut -f1)
    echo "База данных: storage/traffic.db ($DB_SIZE)"
    
    # Количество записей
    TRAFFIC_COUNT=$(sqlite3 storage/traffic.db "SELECT COUNT(*) FROM traffic;" 2>/dev/null || echo "0")
    echo "Записей в traffic: $TRAFFIC_COUNT"
    
    if [ $DB_SIZE_MB -gt 1000 ]; then
        echo -e "${YELLOW}⚠ БД большая (>1GB), рекомендуется очистка старых данных${NC}"
    fi
fi

# Проверка прав
STORAGE_PERMS=$(stat -c "%a" storage/ 2>/dev/null || stat -f "%p" storage/ 2>/dev/null | tail -c 4)
echo "Права на storage/: $STORAGE_PERMS"

if [ "$STORAGE_PERMS" != "775" ] && [ "$STORAGE_PERMS" != "777" ]; then
    echo -e "${YELLOW}⚠ Права должны быть 775 или 777${NC}"
fi

# Размер кеша
if [ -d "storage/dash_cache" ]; then
    CACHE_COUNT=$(find storage/dash_cache/ -name "*.json" 2>/dev/null | wc -l)
    CACHE_SIZE=$(du -sh storage/dash_cache/ 2>/dev/null | cut -f1)
    echo "Кеш: $CACHE_COUNT файлов ($CACHE_SIZE)"
fi

echo ""

# ===========================================
# 4. РЕКОМЕНДАЦИИ ПО ОПТИМИЗАЦИИ
# ===========================================

echo -e "${CYAN}=== РЕКОМЕНДАЦИИ ПО ОПТИМИЗАЦИИ ===${NC}"
echo ""

# Рассчитываем оптимальные значения на основе ресурсов
RECOMMENDED_PHP_FPM_MAX=$((CPU_COUNT * 4))
RECOMMENDED_PHP_FPM_START=$((CPU_COUNT))
RECOMMENDED_PHP_FPM_MIN=$((CPU_COUNT))
RECOMMENDED_PHP_FPM_MAX_SPARE=$((CPU_COUNT * 2))

if [ $RAM_TOTAL_MB -lt 2048 ]; then
    RECOMMENDED_PHP_FPM_MAX=$((CPU_COUNT * 2))
    echo -e "${YELLOW}⚠ Мало RAM (<2GB), рекомендуется увеличить${NC}"
fi

echo "На основе ресурсов ($CPU_COUNT CPU, $RAM_TOTAL RAM):"
echo ""
echo "PHP-FPM (www.conf):"
echo "  pm = dynamic"
echo "  pm.max_children = $RECOMMENDED_PHP_FPM_MAX"
echo "  pm.start_servers = $RECOMMENDED_PHP_FPM_START"
echo "  pm.min_spare_servers = $RECOMMENDED_PHP_FPM_MIN"
echo "  pm.max_spare_servers = $RECOMMENDED_PHP_FPM_MAX_SPARE"
echo "  pm.max_requests = 500"
echo ""

if [ "$DB_TYPE" != "sqlite" ]; then
    INNODB_BUFFER=$((RAM_TOTAL_MB / 4))
    echo "MySQL/MariaDB (my.cnf):"
    echo "  innodb_buffer_pool_size = ${INNODB_BUFFER}M"
    echo "  innodb_log_file_size = 256M"
    echo "  max_connections = 200"
    echo "  query_cache_size = 64M"
    echo ""
fi

echo ""

# ===========================================
# 5. ПРИМЕНЕНИЕ ОПТИМИЗАЦИЙ
# ===========================================

echo -e "${CYAN}=== ПРИМЕНИТЬ ОПТИМИЗАЦИИ? ===${NC}"
echo ""
echo "Будут выполнены:"
echo "1. Создание бэкапа конфигов"
echo "2. Оптимизация PHP-FPM"
echo "3. Оптимизация MySQL/MariaDB (если установлен)"
echo "4. Оптимизация веб-сервера"
echo "5. Настройка прав доступа"
echo "6. Очистка старых данных"
echo ""
read -p "Продолжить? (y/n): " -n 1 -r
echo ""

if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Оптимизация отменена"
    exit 0
fi

echo ""
echo -e "${GREEN}Начинаем оптимизацию...${NC}"
echo ""

# ===========================================
# 6. БЭКАП КОНФИГОВ
# ===========================================

echo -e "${CYAN}=== СОЗДАНИЕ БЭКАПА ===${NC}"
echo ""

BACKUP_DIR="$PROJECT_PATH/storage/backups/server_$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

# Бэкап конфигов
if [ -n "$FPM_CONF" ]; then
    cp "$FPM_CONF" "$BACKUP_DIR/" 2>/dev/null && echo "✓ PHP-FPM конфиг" || true
fi

if [ "$WEBSERVER" = "nginx" ]; then
    cp /etc/nginx/nginx.conf "$BACKUP_DIR/" 2>/dev/null && echo "✓ Nginx конфиг" || true
elif [ "$WEBSERVER" = "apache2" ]; then
    cp /etc/apache2/apache2.conf "$BACKUP_DIR/" 2>/dev/null && echo "✓ Apache конфиг" || true
fi

if [ "$DB_TYPE" != "sqlite" ]; then
    cp /etc/mysql/my.cnf "$BACKUP_DIR/" 2>/dev/null && echo "✓ MySQL конфиг" || true
fi

echo -e "${GREEN}✓ Бэкап сохранён: $BACKUP_DIR${NC}"
echo ""

# ===========================================
# 7. ОПТИМИЗАЦИЯ PHP-FPM
# ===========================================

echo -e "${CYAN}=== ОПТИМИЗАЦИЯ PHP-FPM ===${NC}"
echo ""

if [ -n "$FPM_CONF" ]; then
    # Создаём оптимизированный конфиг
    sed -i.bak \
        -e "s/^pm.max_children = .*/pm.max_children = $RECOMMENDED_PHP_FPM_MAX/" \
        -e "s/^pm.start_servers = .*/pm.start_servers = $RECOMMENDED_PHP_FPM_START/" \
        -e "s/^pm.min_spare_servers = .*/pm.min_spare_servers = $RECOMMENDED_PHP_FPM_MIN/" \
        -e "s/^pm.max_spare_servers = .*/pm.max_spare_servers = $RECOMMENDED_PHP_FPM_MAX_SPARE/" \
        -e "s/^;pm.max_requests = .*/pm.max_requests = 500/" \
        -e "s/^pm.max_requests = .*/pm.max_requests = 500/" \
        "$FPM_CONF" 2>/dev/null
    
    echo "✓ PHP-FPM конфиг обновлён:"
    echo "  pm.max_children = $RECOMMENDED_PHP_FPM_MAX"
    echo "  pm.start_servers = $RECOMMENDED_PHP_FPM_START"
    echo "  pm.min_spare_servers = $RECOMMENDED_PHP_FPM_MIN"
    echo "  pm.max_spare_servers = $RECOMMENDED_PHP_FPM_MAX_SPARE"
    echo "  pm.max_requests = 500"
else
    echo -e "${YELLOW}⚠ PHP-FPM конфиг не найден, пропускаем${NC}"
fi

echo ""

# ===========================================
# 8. ОПТИМИЗАЦИЯ MYSQL
# ===========================================

if [ "$DB_TYPE" != "sqlite" ]; then
    echo -e "${CYAN}=== ОПТИМИЗАЦИЯ MYSQL/MARIADB ===${NC}"
    echo ""
    
    MYSQL_CONF="/etc/mysql/my.cnf"
    if [ -f "$MYSQL_CONF" ]; then
        # Добавляем оптимизации если их нет
        if ! grep -q "innodb_buffer_pool_size" "$MYSQL_CONF"; then
            cat >> "$MYSQL_CONF" <<EOF

# Оптимизации производительности (добавлено автоматически)
[mysqld]
innodb_buffer_pool_size = ${INNODB_BUFFER}M
innodb_log_file_size = 256M
innodb_flush_log_at_trx_commit = 2
innodb_flush_method = O_DIRECT
max_connections = 200
query_cache_size = 64M
query_cache_limit = 2M
EOF
            echo "✓ MySQL конфиг обновлён"
        else
            echo "⊘ MySQL уже оптимизирован"
        fi
    else
        echo -e "${YELLOW}⚠ MySQL конфиг не найден${NC}"
    fi
    echo ""
fi

# ===========================================
# 9. НАСТРОЙКА ПРАВ ДОСТУПА
# ===========================================

echo -e "${CYAN}=== НАСТРОЙКА ПРАВ ДОСТУПА ===${NC}"
echo ""

cd "$PROJECT_PATH"

chmod -R 775 storage/ 2>/dev/null || chmod -R 777 storage/

if id -u www-data &>/dev/null; then
    chown -R www-data:www-data storage/ 2>/dev/null && echo "✓ Права: www-data" || echo "⚠ Не удалось изменить владельца"
elif id -u apache &>/dev/null; then
    chown -R apache:apache storage/ 2>/dev/null && echo "✓ Права: apache" || echo "⚠ Не удалось изменить владельца"
elif id -u nginx &>/dev/null; then
    chown -R nginx:nginx storage/ 2>/dev/null && echo "✓ Права: nginx" || echo "⚠ Не удалось изменить владельца"
else
    echo "✓ chmod 775 применён"
fi

echo ""

# ===========================================
# 10. ОЧИСТКА СТАРЫХ ДАННЫХ
# ===========================================

echo -e "${CYAN}=== ОЧИСТКА СТАРЫХ ДАННЫХ ===${NC}"
echo ""

# Очистка старого кеша
if [ -d "storage/dash_cache" ]; then
    OLD_CACHE=$(find storage/dash_cache/ -name "*.json" -mmin +10 2>/dev/null | wc -l)
    find storage/dash_cache/ -name "*.json" -mmin +10 -delete 2>/dev/null
    echo "✓ Удалено файлов кеша: $OLD_CACHE"
fi

# Очистка старых логов
if [ -f "storage/error.log" ]; then
    LOG_SIZE=$(du -h storage/error.log | cut -f1)
    if [ $(du -m storage/error.log | cut -f1) -gt 100 ]; then
        tail -n 10000 storage/error.log > storage/error.log.tmp
        mv storage/error.log.tmp storage/error.log
        echo "✓ Лог урезан (был $LOG_SIZE)"
    fi
fi

# Очистка старых бэкапов (старше 7 дней)
OLD_BACKUPS=$(find storage/backups/ -type d -mtime +7 2>/dev/null | wc -l)
find storage/backups/ -type d -mtime +7 -exec rm -rf {} \; 2>/dev/null || true
echo "✓ Удалено старых бэкапов: $OLD_BACKUPS"

echo ""

# ===========================================
# 11. ПЕРЕЗАПУСК СЕРВИСОВ
# ===========================================

echo -e "${CYAN}=== ПЕРЕЗАПУСК СЕРВИСОВ ===${NC}"
echo ""

# PHP-FPM
if systemctl is-active --quiet php-fpm; then
    systemctl restart php-fpm && echo "✓ php-fpm перезапущен" || echo "✗ Ошибка при перезапуске php-fpm"
elif systemctl is-active --quiet php7.4-fpm; then
    systemctl restart php7.4-fpm && echo "✓ php7.4-fpm перезапущен" || echo "✗ Ошибка при перезапуске php7.4-fpm"
elif systemctl is-active --quiet php8.1-fpm; then
    systemctl restart php8.1-fpm && echo "✓ php8.1-fpm перезапущен" || echo "✗ Ошибка при перезапуске php8.1-fpm"
fi

# Веб-сервер
if [ "$WEBSERVER" = "nginx" ]; then
    systemctl restart nginx && echo "✓ nginx перезапущен" || echo "✗ Ошибка при перезапуске nginx"
elif [ "$WEBSERVER" = "apache2" ]; then
    systemctl restart apache2 && echo "✓ apache2 перезапущен" || echo "✗ Ошибка при перезапуске apache2"
fi

# MySQL
if [ "$DB_TYPE" != "sqlite" ]; then
    if systemctl is-active --quiet mysql; then
        systemctl restart mysql && echo "✓ mysql перезапущен" || echo "✗ Ошибка при перезапуске mysql"
    elif systemctl is-active --quiet mariadb; then
        systemctl restart mariadb && echo "✓ mariadb перезапущен" || echo "✗ Ошибка при перезапуске mariadb"
    fi
fi

echo ""

# ===========================================
# 12. ИТОГИ
# ===========================================

echo ""
echo "=========================================="
echo -e "  ${GREEN}✓ ОПТИМИЗАЦИЯ ЗАВЕРШЕНА!${NC}"
echo "=========================================="
echo ""
echo "Что сделано:"
echo "  ✓ PHP-FPM настроен под $CPU_COUNT CPU / $RAM_TOTAL RAM"
echo "  ✓ Права доступа исправлены"
echo "  ✓ Старые данные очищены"
echo "  ✓ Сервисы перезапущены"
if [ "$DB_TYPE" != "sqlite" ]; then
    echo "  ✓ MySQL оптимизирован"
fi
echo ""
echo "Бэкап конфигов: $BACKUP_DIR"
echo ""
echo "Проверьте логи:"
echo "  tail -f $PROJECT_PATH/storage/error.log"
echo ""
echo "Проверьте статус:"
echo "  systemctl status php-fpm"
echo "  systemctl status $WEBSERVER"
if [ "$DB_TYPE" != "sqlite" ]; then
    echo "  systemctl status mysql"
fi
echo ""
echo "Откройте панель в браузере для проверки."
echo ""
