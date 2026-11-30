@echo off
chcp 65001 >nul
echo ==========================================
echo   Загрузка оптимизаций на сервер
echo ==========================================
echo.
echo Сервер: 45.81.21.60
echo Пользователь: root
echo Пароль: K5hFqXBPvXpP
echo.
echo ВНИМАНИЕ: При запросе пароля введите: K5hFqXBPvXpP
echo.
pause

cd /d "D:\New folder"

echo.
echo [1/6] Загрузка app\src\db.php...
scp -o StrictHostKeyChecking=no app\src\db.php root@45.81.21.60:/var/www/html/app/src/
if %ERRORLEVEL% NEQ 0 (
    echo ОШИБКА: Не удалось загрузить db.php
    pause
    exit /b 1
)

echo [2/6] Загрузка app\src\cache.php...
scp -o StrictHostKeyChecking=no app\src\cache.php root@45.81.21.60:/var/www/html/app/src/

echo [3/6] Загрузка lib\stats_agg.php...
scp -o StrictHostKeyChecking=no lib\stats_agg.php root@45.81.21.60:/var/www/html/lib/

echo [4/6] Загрузка lib\sql_indexes.php...
scp -o StrictHostKeyChecking=no lib\sql_indexes.php root@45.81.21.60:/var/www/html/lib/

echo [5/6] Загрузка app\stats.php...
scp -o StrictHostKeyChecking=no app\stats.php root@45.81.21.60:/var/www/html/app/

echo [6/6] Загрузка tools\apply_indexes.php...
scp -o StrictHostKeyChecking=no tools\apply_indexes.php root@45.81.21.60:/var/www/html/tools/

echo.
echo ✓ Все файлы загружены!
echo.
echo Теперь подключаемся к серверу для применения оптимизаций...
echo.
echo ВЫПОЛНИТЕ НА СЕРВЕРЕ:
echo   cd /var/www/html
echo   php tools/apply_indexes.php
echo   chmod -R 775 storage/
echo   systemctl restart php-fpm
echo   systemctl restart nginx
echo.

ssh root@45.81.21.60

pause
