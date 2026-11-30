@echo off
cd /d "%~dp0"
echo Starting PHP server at http://0.0.0.0:8000
echo Dashboard (PC):    http://127.0.0.1:8000/dashboard
echo Dashboard (phone):   http://192.168.0.186:8000/dashboard
echo Streams:             http://127.0.0.1:8000/thread1/api.php
echo.
echo If phone cannot connect: allow port 8000 in Windows Firewall + Mullvad Local network sharing
echo.
php -S 0.0.0.0:8000 router.php
