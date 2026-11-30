#!/bin/bash
# Скрипт развёртывания оптимизаций производительности
# Использование: bash deploy_optimizations.sh

set -e

echo "=========================================="
echo "  Применение оптимизаций производительности"
echo "=========================================="
echo ""

# Цвета для вывода
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Определяем путь к проекту
if [ -d "/var/www/html" ] && [ -f "/var/www/html/app/config.php" ]; then
    PROJECT_PATH="/var/www/html"
elif [ -d "/home/panel" ] && [ -f "/home/panel/app/config.php" ]; then
    PROJECT_PATH="/home/panel"
else
    echo -e "${RED}✗ Проект не найден!${NC}"
    echo "Укажите путь: bash $0 /путь/к/проекту"
    exit 1
fi

if [ -n "$1" ]; then
    PROJECT_PATH="$1"
fi

cd "$PROJECT_PATH" || exit 1
echo -e "${GREEN}✓ Проект: $PROJECT_PATH${NC}"
echo ""

# Проверка системных требований
echo "=== Проверка системы ==="
echo "ОС: $(cat /etc/os-release | grep PRETTY_NAME | cut -d= -f2 | tr -d '"')"
echo "CPU: $(nproc) ядер"
echo "RAM: $(free -h | awk '/^Mem:/ {print $2}')"
echo "Диск: $(df -h . | awk 'NR==2 {print $4}' | tr -d '\n') свободно"
echo ""

# Проверка PHP
echo "=== Проверка PHP ==="
PHP_VERSION=$(php -r 'echo PHP_VERSION;' 2>/dev/null || echo "не найден")
if [ "$PHP_VERSION" = "не найден" ]; then
    echo -e "${RED}✗ PHP не найден!${NC}"
    exit 1
fi
echo -e "${GREEN}✓ PHP $PHP_VERSION${NC}"

# Проверка необходимых расширений
for ext in pdo pdo_mysql mbstring json; do
    if php -m | grep -q "^$ext$"; then
        echo -e "${GREEN}✓ $ext${NC}"
    else
        echo -e "${YELLOW}⚠ $ext не найден${NC}"
    fi
done
echo ""

# Проверка БД
echo "=== Проверка базы данных ==="
if grep -q "DB_DRIVER.*mysql" app/config.local.php 2>/dev/null; then
    echo "Тип БД: MySQL/MariaDB"
    if command -v mysql &> /dev/null; then
        MYSQL_VERSION=$(mysql --version | awk '{print $5}' | tr -d ',')
        echo -e "${GREEN}✓ MySQL $MYSQL_VERSION${NC}"
    fi
else
    echo "Тип БД: SQLite"
    if [ -f "storage/traffic.db" ]; then
        DB_SIZE=$(du -h storage/traffic.db | cut -f1)
        echo -e "${GREEN}✓ traffic.db ($DB_SIZE)${NC}"
    fi
fi
echo ""

# Бэкап конфигов
echo "=== Создание бэкапа ==="
BACKUP_DIR="storage/backups/$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

for file in app/src/db.php app/src/cache.php lib/stats_agg.php lib/sql_indexes.php app/stats.php; do
    if [ -f "$file" ]; then
        cp "$file" "$BACKUP_DIR/"
        echo -e "${GREEN}✓ Сохранён: $file${NC}"
    fi
done

if [ -f "storage/traffic.db" ]; then
    sqlite3 storage/traffic.db ".backup $BACKUP_DIR/traffic.db" 2>/dev/null || \
        cp storage/traffic.db "$BACKUP_DIR/ 2>/dev/null" || \
        echo -e "${YELLOW}⚠ Не удалось сделать бэкап БД${NC}"
fi
echo -e "${GREEN}✓ Бэкап сохранён: $BACKUP_DIR${NC}"
echo ""

# Применение индексов
echo "=== Применение индексов ==="
if [ -f "tools/apply_indexes.php" ]; then
    php tools/apply_indexes.php 2>&1 | tee "$BACKUP_DIR/indexes_output.log"
else
    echo -e "${YELLOW}⚠ tools/apply_indexes.php не найден${NC}"
fi
echo ""

# Настройка прав доступа
echo "=== Настройка прав доступа ==="
if [ -d "storage" ]; then
    chmod -R 775 storage/ 2>/dev/null || chmod -R 777 storage/
    
    # Пытаемся определить веб-сервер
    if id -u www-data &>/dev/null; then
        chown -R www-data:www-data storage/ 2>/dev/null && echo -e "${GREEN}✓ Права: www-data${NC}" || echo -e "${YELLOW}⚠ Не удалось изменить владельца${NC}"
    elif id -u apache &>/dev/null; then
        chown -R apache:apache storage/ 2>/dev/null && echo -e "${GREEN}✓ Права: apache${NC}" || echo -e "${YELLOW}⚠ Не удалось изменить владельца${NC}"
    elif id -u nginx &>/dev/null; then
        chown -R nginx:nginx storage/ 2>/dev/null && echo -e "${GREEN}✓ Права: nginx${NC}" || echo -e "${YELLOW}⚠ Не удалось изменить владельца${NC}"
    else
        echo -e "${YELLOW}⚠ Веб-пользователь не определён, chmod применён${NC}"
    fi
fi
echo ""

# Очистка кеша
echo "=== Очистка старого кеша ==="
if [ -d "storage/dash_cache" ]; then
    CACHE_COUNT=$(find storage/dash_cache/ -name "*.json" -mmin +10 2>/dev/null | wc -l)
    find storage/dash_cache/ -name "*.json" -mmin +10 -delete 2>/dev/null
    echo -e "${GREEN}✓ Удалено файлов кеша: $CACHE_COUNT${NC}"
fi
echo ""

# Оптимизация SQLite
if [ -f "storage/traffic.db" ]; then
    echo "=== Оптимизация SQLite ==="
    sqlite3 storage/traffic.db "PRAGMA optimize;" 2>/dev/null || echo -e "${YELLOW}⚠ PRAGMA optimize пропущен${NC}"
    sqlite3 storage/traffic.db "PRAGMA wal_checkpoint(TRUNCATE);" 2>/dev/null && echo -e "${GREEN}✓ WAL checkpoint выполнен${NC}" || echo -e "${YELLOW}⚠ WAL checkpoint пропущен${NC}"
    echo ""
fi

# Проверка конфигурации PHP-FPM
echo "=== Рекомендации по PHP-FPM ==="
FPM_CONF=$(find /etc/php* -name "www.conf" 2>/dev/null | head -n 1)
if [ -n "$FPM_CONF" ]; then
    echo "Конфиг: $FPM_CONF"
    PM_MAX=$(grep "^pm.max_children" "$FPM_CONF" | awk '{print $3}' || echo "не найден")
    echo "pm.max_children = $PM_MAX"
    
    CPU_COUNT=$(nproc)
    RECOMMENDED=$((CPU_COUNT * 4))
    if [ "$PM_MAX" -lt "$RECOMMENDED" ]; then
        echo -e "${YELLOW}⚠ Рекомендуется увеличить до $RECOMMENDED${NC}"
    else
        echo -e "${GREEN}✓ Значение оптимально${NC}"
    fi
else
    echo -e "${YELLOW}⚠ PHP-FPM конфиг не найден${NC}"
fi
echo ""

# Итоговая проверка
echo "=========================================="
echo "  ИТОГИ"
echo "=========================================="
echo ""
echo -e "${GREEN}✓ Оптимизации применены успешно!${NC}"
echo ""
echo "Следующие шаги:"
echo "1. Перезапустить PHP-FPM:"
echo "   systemctl restart php-fpm"
echo "   # или"
echo "   systemctl restart php7.4-fpm"
echo ""
echo "2. Перезапустить веб-сервер (если нужно):"
echo "   systemctl restart nginx"
echo "   # или"
echo "   systemctl restart apache2"
echo ""
echo "3. Проверить логи:"
echo "   tail -f $PROJECT_PATH/storage/error.log"
echo ""
echo "4. Проверить панель в браузере"
echo ""
echo "Откат изменений (если нужно):"
echo "   cd $PROJECT_PATH"
echo "   cp -r $BACKUP_DIR/* ."
echo ""
