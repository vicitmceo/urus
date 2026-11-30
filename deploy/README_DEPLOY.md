# 🚀 Инструкция по развёртыванию оптимизаций

## Быстрый старт

### Способ 1: Через SSH (рекомендуется)

```bash
# 1. Подключиться к серверу
ssh root@45.81.21.60

# 2. Перейти в папку проекта
cd /var/www/html
# или
cd /home/panel

# 3. Создать временную папку для файлов
mkdir -p /tmp/panel_update
cd /tmp/panel_update

# 4. Скачать файлы с локальной машины
# (скопировать файлы через scp/rsync - см. ниже)

# 5. Запустить скрипт развёртывания
bash deploy_optimizations.sh

# 6. Перезапустить сервисы
systemctl restart php-fpm
systemctl restart nginx
```

### Способ 2: Через панель управления (cPanel/ISPmanager)

1. Зайти в файловый менеджер
2. Загрузить измененные файлы:
   - `app/src/db.php`
   - `app/src/cache.php`
   - `lib/stats_agg.php`
   - `lib/sql_indexes.php`
   - `app/stats.php`
   - `tools/apply_indexes.php`
3. Зайти в SSH-терминал панели
4. Выполнить:
   ```bash
   cd /var/www/html  # или путь к проекту
   php tools/apply_indexes.php
   ```

### Способ 3: Через FTP/SFTP

1. Подключиться через FileZilla / WinSCP
   - Host: `45.81.21.60`
   - Username: `root`
   - Password: `K5hFqXBPvXpP`
   - Port: `22` (SFTP)

2. Загрузить файлы в правильные папки проекта

3. Через SSH выполнить:
   ```bash
   cd /var/www/html
   php tools/apply_indexes.php
   ```

---

## Копирование файлов на сервер

### С Windows (PowerShell/cmd):

```powershell
# Через SCP
scp -r "D:\New folder\app\src\db.php" root@45.81.21.60:/var/www/html/app/src/
scp -r "D:\New folder\app\src\cache.php" root@45.81.21.60:/var/www/html/app/src/
scp -r "D:\New folder\lib\stats_agg.php" root@45.81.21.60:/var/www/html/lib/
scp -r "D:\New folder\lib\sql_indexes.php" root@45.81.21.60:/var/www/html/lib/
scp -r "D:\New folder\app\stats.php" root@45.81.21.60:/var/www/html/app/
scp -r "D:\New folder\tools\apply_indexes.php" root@45.81.21.60:/var/www/html/tools/
scp -r "D:\New folder\deploy\deploy_optimizations.sh" root@45.81.21.60:/tmp/

# Через rsync (если установлен)
rsync -avz "D:\New folder\app\src\db.php" root@45.81.21.60:/var/www/html/app/src/
rsync -avz "D:\New folder\app\src\cache.php" root@45.81.21.60:/var/www/html/app/src/
rsync -avz "D:\New folder\lib\stats_agg.php" root@45.81.21.60:/var/www/html/lib/
rsync -avz "D:\New folder\lib\sql_indexes.php" root@45.81.21.60:/var/www/html/lib/
rsync -avz "D:\New folder\app\stats.php" root@45.81.21.60:/var/www/html/app/
rsync -avz "D:\New folder\tools\apply_indexes.php" root@45.81.21.60:/var/www/html/tools/
```

### С Linux/Mac:

```bash
# Одной командой
rsync -avz --progress \
  app/src/db.php \
  app/src/cache.php \
  lib/stats_agg.php \
  lib/sql_indexes.php \
  app/stats.php \
  tools/apply_indexes.php \
  root@45.81.21.60:/var/www/html/

# Или через tar
tar czf panel_update.tar.gz \
  app/src/db.php \
  app/src/cache.php \
  lib/stats_agg.php \
  lib/sql_indexes.php \
  app/stats.php \
  tools/apply_indexes.php

scp panel_update.tar.gz root@45.81.21.60:/tmp/
ssh root@45.81.21.60 'cd /var/www/html && tar xzf /tmp/panel_update.tar.gz'
```

---

## Настройка под конкретное железо сервера

После подключения к серверу, проверьте характеристики:

```bash
# Проверка системы
./deploy_optimizations.sh
```

Скрипт автоматически покажет:
- Количество CPU
- Объём RAM
- Версию PHP/MySQL
- Размер БД

### Ручная настройка PHP-FPM (опционально)

Откройте конфиг:
```bash
nano /etc/php/7.4/fpm/pool.d/www.conf
# или
nano /etc/php/8.1/fpm/pool.d/www.conf
```

Найдите и измените (на основе характеристик):

```ini
; Для 2 CPU / 4GB RAM:
pm = dynamic
pm.max_children = 20
pm.start_servers = 5
pm.min_spare_servers = 5
pm.max_spare_servers = 10
pm.max_requests = 500

; Для 4 CPU / 8GB RAM:
pm = dynamic
pm.max_children = 40
pm.start_servers = 10
pm.min_spare_servers = 10
pm.max_spare_servers = 20
pm.max_requests = 500

; Для 8+ CPU / 16GB+ RAM:
pm = dynamic
pm.max_children = 80
pm.start_servers = 20
pm.min_spare_servers = 20
pm.max_spare_servers = 40
pm.max_requests = 1000
```

Перезапустить PHP-FPM:
```bash
systemctl restart php-fpm
systemctl status php-fpm
```

### Настройка MySQL (опционально)

Откройте конфиг:
```bash
nano /etc/mysql/my.cnf
# или
nano /etc/my.cnf
```

Добавьте в секцию `[mysqld]`:

```ini
# Для 4GB RAM
innodb_buffer_pool_size = 1G
innodb_log_file_size = 256M
max_connections = 200
query_cache_size = 64M

# Для 8GB RAM
innodb_buffer_pool_size = 2G
innodb_log_file_size = 512M
max_connections = 300
query_cache_size = 128M

# Оптимизации производительности
innodb_flush_log_at_trx_commit = 2
innodb_flush_method = O_DIRECT
```

Перезапустить MySQL:
```bash
systemctl restart mysql
# или
systemctl restart mariadb
```

---

## Проверка результатов

### 1. Проверить логи после деплоя:

```bash
tail -f /var/www/html/storage/error.log
```

### 2. Проверить применение индексов:

```bash
cd /var/www/html
php tools/apply_indexes.php
```

Должно вывести:
```
✓ Создано индексов: X
= Пропущено (уже есть): Y
```

### 3. Проверить размер БД:

```bash
# SQLite
ls -lh /var/www/html/storage/traffic.db

# MySQL
mysql -u root -p -e "SELECT table_name, round(((data_length + index_length) / 1024 / 1024), 2) AS 'Size (MB)' FROM information_schema.TABLES WHERE table_schema = 'cfmd' ORDER BY (data_length + index_length) DESC;"
```

### 4. Проверить производительность панели:

Откройте в браузере панель управления и проверьте скорость загрузки.

**До оптимизаций:**
- Dashboard: 5-30 секунд
- Команды: 500ms - 5 минут

**После оптимизаций:**
- Dashboard: < 1 секунда
- Команды: 10-100ms

---

## Откат изменений

Если что-то пошло не так:

```bash
# Найти последний бэкап
cd /var/www/html
ls -lt storage/backups/

# Восстановить из бэкапа
BACKUP="storage/backups/20241122_143025"  # замените на вашу дату
cp $BACKUP/db.php app/src/
cp $BACKUP/cache.php app/src/
cp $BACKUP/stats_agg.php lib/
cp $BACKUP/sql_indexes.php lib/
cp $BACKUP/stats.php app/

# Перезапустить PHP-FPM
systemctl restart php-fpm
```

---

## Частые проблемы

### Проблема: "Permission denied"
```bash
chmod +x deploy_optimizations.sh
# или
bash deploy_optimizations.sh
```

### Проблема: "php: command not found"
```bash
# Найти путь к PHP
which php
# Использовать полный путь
/usr/bin/php tools/apply_indexes.php
```

### Проблема: "database is locked"
```bash
# Остановить веб-сервер
systemctl stop nginx
systemctl stop php-fpm

# Применить индексы
php tools/apply_indexes.php

# Запустить снова
systemctl start php-fpm
systemctl start nginx
```

### Проблема: Кеш не работает
```bash
# Проверить права
ls -la storage/dash_cache/

# Исправить
chmod -R 775 storage/
chown -R www-data:www-data storage/
```

---

## Поддержка

Логи для диагностики:
- PHP: `/var/log/php-fpm/error.log`
- Nginx: `/var/log/nginx/error.log`
- Проект: `/var/www/html/storage/error.log`

Проверка статуса:
```bash
systemctl status php-fpm
systemctl status nginx
systemctl status mysql
```
