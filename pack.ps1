$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Out = Join-Path $Root 'panel-pack.tar.gz'
if (Test-Path $Out) { Remove-Item -Force $Out }

$exclude = @(
    '.git',
    'node_modules',
    'ui/node_modules',
    'storage',
    'data',
    'scratch',
    'botlists',
    'crypt',
    'agent/build',
    'bin/plink.exe',
    'config.local.php',
    'app/config.local.php',
    'users_data.db',
    '*.zip',
    '*.tar.gz',
    '*.7z',
    '*.log'
)

$args = @('-czf', $Out)
foreach ($e in $exclude) { $args += "--exclude=$e" }
$args += '-C'
$args += $Root
$args += '.'

& tar.exe @args
if ($LASTEXITCODE -ne 0) { throw "tar failed: $LASTEXITCODE" }

$size = [math]::Round((Get-Item $Out).Length / 1MB, 1)
Write-Host ""
Write-Host "Archive: $Out ($size MB)"
Write-Host "On the server, outside /var/www/html:"
Write-Host "  mkdir -p /tmp/cfmd-pack && tar -xzf panel-pack.tar.gz -C /tmp/cfmd-pack"
Write-Host "  sudo bash /tmp/cfmd-pack/deploy/apply.sh"
