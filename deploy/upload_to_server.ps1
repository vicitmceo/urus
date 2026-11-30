# Скрипт загрузки оптимизаций на сервер
# Использование: powershell -ExecutionPolicy Bypass -File upload_to_server.ps1

$SERVER = "45.81.21.60"
$USER = "root"
$PASSWORD = "K5hFqXBPvXpP"
$PROJECT_PATH = "/var/www/html"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Загрузка оптимизаций на сервер" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Проверка наличия файлов
$FILES = @(
    "app\src\db.php",
    "app\src\cache.php",
    "lib\stats_agg.php",
    "lib\sql_indexes.php",
    "app\stats.php",
    "tools\apply_indexes.php",
    "deploy\deploy_optimizations.sh"
)

Write-Host "Проверка файлов..." -ForegroundColor Yellow
foreach ($file in $FILES) {
    if (Test-Path $file) {
        Write-Host "[OK] $file" -ForegroundColor Green
    } else {
        Write-Host "[ОШИБКА] Не найден: $file" -ForegroundColor Red
        exit 1
    }
}
Write-Host ""

# Вариант 1: Через SCP (если установлен OpenSSH)
Write-Host "=== Вариант 1: Загрузка через SCP ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "Команды для копирования (выполните вручную):" -ForegroundColor Yellow
Write-Host ""

foreach ($file in $FILES) {
    $remotePath = "$PROJECT_PATH/$($file -replace '\\', '/')"
    Write-Host "scp `"$file`" ${USER}@${SERVER}:$remotePath" -ForegroundColor White
}

Write-Host ""
Write-Host "=== Вариант 2: Через WinSCP ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "1. Скачайте WinSCP: https://winscp.net/eng/download.php" -ForegroundColor White
Write-Host "2. Подключитесь:" -ForegroundColor White
Write-Host "   - Протокол: SFTP" -ForegroundColor Gray
Write-Host "   - Хост: $SERVER" -ForegroundColor Gray
Write-Host "   - Порт: 22" -ForegroundColor Gray
Write-Host "   - Пользователь: $USER" -ForegroundColor Gray
Write-Host "   - Пароль: $PASSWORD" -ForegroundColor Gray
Write-Host "3. Скопируйте файлы в соответствующие папки проекта" -ForegroundColor White
Write-Host ""

Write-Host "=== Вариант 3: Создать архив для загрузки ===" -ForegroundColor Cyan
Write-Host ""

if (Get-Command "tar" -ErrorAction SilentlyContinue) {
    Write-Host "Создание архива..." -ForegroundColor Yellow
    
    # Создаём список файлов для архива
    $fileList = $FILES -join " "
    
    # Создаём архив
    & tar -czf panel_optimizations.tar.gz $FILES OPTIMIZATION.md deploy\README_DEPLOY.md
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[OK] Архив создан: panel_optimizations.tar.gz" -ForegroundColor Green
        Write-Host ""
        Write-Host "Загрузите архив на сервер и распакуйте:" -ForegroundColor White
        Write-Host "scp panel_optimizations.tar.gz ${USER}@${SERVER}:/tmp/" -ForegroundColor Gray
        Write-Host "ssh ${USER}@${SERVER} 'cd $PROJECT_PATH && tar xzf /tmp/panel_optimizations.tar.gz'" -ForegroundColor Gray
    } else {
        Write-Host "[ОШИБКА] Не удалось создать архив" -ForegroundColor Red
    }
} else {
    Write-Host "tar не найден. Используйте WinSCP или ручное копирование." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "=== После загрузки файлов ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "Подключитесь к серверу и выполните:" -ForegroundColor White
Write-Host "ssh ${USER}@${SERVER}" -ForegroundColor Gray
Write-Host "cd $PROJECT_PATH" -ForegroundColor Gray
Write-Host "bash deploy/deploy_optimizations.sh" -ForegroundColor Gray
Write-Host ""
