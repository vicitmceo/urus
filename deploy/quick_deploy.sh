#!/bin/bash
# Быстрое применение оптимизаций без проверок
# Использование: bash quick_deploy.sh

set -e

cd /var/www/html 2>/dev/null || cd /home/panel 2>/dev/null || { echo "Проект не найден!"; exit 1; }

echo "Применение индексов..."
php tools/apply_indexes.php

echo ""
echo "Очистка кеша..."
find storage/dash_cache/ -name "*.json" -delete 2>/dev/null || true

echo ""
echo "Настройка прав..."
chmod -R 775 storage/ 2>/dev/null || chmod -R 777 storage/
chown -R www-data:www-data storage/ 2>/dev/null || chown -R apache:apache storage/ 2>/dev/null || true

echo ""
echo "Оптимизация SQLite..."
if [ -f "storage/traffic.db" ]; then
    sqlite3 storage/traffic.db "PRAGMA optimize; PRAGMA wal_checkpoint(TRUNCATE);" 2>/dev/null || true
fi

echo ""
echo "✓ Готово! Перезапустите PHP-FPM:"
echo "  systemctl restart php-fpm"
echo "  systemctl restart nginx"
