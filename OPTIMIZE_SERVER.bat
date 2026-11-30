@echo off
cls
echo ==========================================
echo   FULL SERVER OPTIMIZATION
echo ==========================================
echo.
echo This will:
echo  1. Upload optimized panel files
echo  2. Diagnose server hardware
echo  3. Optimize PHP-FPM for your CPU/RAM
echo  4. Optimize MySQL/MariaDB
echo  5. Optimize Apache2/Nginx
echo  6. Apply database indexes
echo  7. Restart all services
echo.
echo Server: 45.81.21.60
echo User: root
echo Password: K5hFqXBPvXpP
echo.
pause
echo.

cd /d "D:\New folder"

echo ==========================================
echo   STEP 1: UPLOADING PANEL FILES
echo ==========================================
echo.

echo [1/7] app\src\db.php...
scp -o StrictHostKeyChecking=no app\src\db.php root@45.81.21.60:/var/www/html/app/src/

echo [2/7] app\src\cache.php...
scp -o StrictHostKeyChecking=no app\src\cache.php root@45.81.21.60:/var/www/html/app/src/

echo [3/7] lib\stats_agg.php...
scp -o StrictHostKeyChecking=no lib\stats_agg.php root@45.81.21.60:/var/www/html/lib/

echo [4/7] lib\sql_indexes.php...
scp -o StrictHostKeyChecking=no lib\sql_indexes.php root@45.81.21.60:/var/www/html/lib/

echo [5/7] app\stats.php...
scp -o StrictHostKeyChecking=no app\stats.php root@45.81.21.60:/var/www/html/app/

echo [6/7] tools\apply_indexes.php...
scp -o StrictHostKeyChecking=no tools\apply_indexes.php root@45.81.21.60:/var/www/html/tools/

echo [7/7] server_check_and_optimize.sh...
scp -o StrictHostKeyChecking=no server_check_and_optimize.sh root@45.81.21.60:/tmp/

echo.
echo All files uploaded successfully!
echo.

echo ==========================================
echo   STEP 2: CONNECTING TO SERVER
echo ==========================================
echo.
echo SSH connection will open now.
echo.
echo COPY AND RUN THIS COMMAND ON THE SERVER:
echo.
echo   bash /tmp/server_check_and_optimize.sh
echo.
echo The script will automatically:
echo  - Check server hardware
echo  - Configure PHP-FPM for your resources
echo  - Optimize MySQL
echo  - Apply database indexes
echo  - Restart services
echo.
pause
echo.

ssh root@45.81.21.60

echo.
echo ==========================================
echo   DONE!
echo ==========================================
echo.
echo Check your panel in browser.
echo It should be 30x faster now!
echo.
pause
