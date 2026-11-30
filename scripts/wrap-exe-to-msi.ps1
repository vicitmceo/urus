#Requires -Version 5.1
<#
.SYNOPSIS
  Оборачивает .exe в .msi: кладёт в %LOCALAPPDATA%\<Name>\ и запускает после установки.

.EXAMPLE
  .\wrap-exe-to-msi.ps1 -Exe C:\test\app.exe
  .\wrap-exe-to-msi.ps1 -Exe C:\test\app.exe -Out C:\test\app.msi -Name MyApp
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Exe,

    [string]$Out = '',

    [string]$Name = 'App',

    [string]$Version = '1.0.0'
)

$ErrorActionPreference = 'Stop'
$WixUtilVersion = '5.0.2'

function Find-Wix {
    $cmd = Get-Command wix -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $userTools = Join-Path $env:USERPROFILE '.dotnet\tools\wix.exe'
    if (Test-Path $userTools) { return $userTools }
    return $null
}

function Get-WixUtilExtDll {
    $cacheRoot = Join-Path $env:LOCALAPPDATA 'cfmd-wixext'
    $extDll = Join-Path $cacheRoot "util-$WixUtilVersion\wixext5\WixToolset.Util.wixext.dll"
    if (Test-Path $extDll) { return $extDll }

    New-Item -ItemType Directory -Force -Path (Split-Path $extDll) | Out-Null
    $nupkg = Join-Path $cacheRoot "util-$WixUtilVersion.nupkg"
    $url = "https://api.nuget.org/v3-flatcontainer/wixtoolset.util.wixext/$WixUtilVersion/wixtoolset.util.wixext.$WixUtilVersion.nupkg"
    Write-Host "Downloading WixToolset.Util.wixext $WixUtilVersion ..."
    Invoke-WebRequest -Uri $url -OutFile $nupkg
    $zip = [IO.Path]::ChangeExtension($nupkg, '.zip')
    Copy-Item $nupkg $zip -Force
    $dest = Join-Path $cacheRoot "util-$WixUtilVersion"
    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
    Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
    if (-not (Test-Path $extDll)) {
        throw "Util.wixext dll not found after download: $extDll"
    }
    return $extDll
}

$exePath = (Resolve-Path -LiteralPath $Exe).Path
if ([IO.Path]::GetExtension($exePath) -ne '.exe') {
    throw "Need .exe file, got: $exePath"
}

if (-not $Out) {
    $Out = [IO.Path]::ChangeExtension($exePath, '.msi')
} else {
    $Out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
}

$wix = Find-Wix
if (-not $wix) {
    Write-Host "WiX not found. Installing: dotnet tool install --global wix"
    dotnet tool install --global wix | Out-Host
    $wix = Find-Wix
    if (-not $wix) { throw 'wix CLI still not found after install' }
}

$utilExt = Get-WixUtilExtDll

if ($Version -notmatch '^\d+\.\d+\.\d+(\.\d+)?$') {
    throw "Version must look like 1.0.0, got: $Version"
}
if ($Version -match '^\d+\.\d+\.\d+$') {
    $Version = "$Version.0"
}

# WiX Directory Name: keep simple
if ($Name -notmatch '^[A-Za-z0-9 _-]+$') {
    throw "Name has bad chars: $Name"
}

$upgradeCode = [guid]::NewGuid().ToString().ToUpperInvariant()
$compGuid = [guid]::NewGuid().ToString().ToUpperInvariant()
$fileName = [IO.Path]::GetFileName($exePath)
$safeId = ($fileName -replace '[^A-Za-z0-9_]', '_')
if ($safeId -match '^\d') { $safeId = "F_$safeId" }

$work = Join-Path $env:TEMP ("msi-wrap-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
try {
    $payloadDir = Join-Path $work 'payload'
    New-Item -ItemType Directory -Path $payloadDir | Out-Null
    Copy-Item -LiteralPath $exePath -Destination (Join-Path $payloadDir $fileName)

    # Unpack to %LOCALAPPDATA%\<Name>\ then ShellExecute the exe (works under msiexec /qn)
    $wxs = @"
<?xml version="1.0" encoding="UTF-8"?>
<Wix xmlns="http://wixtoolset.org/schemas/v4/wxs">
  <Package
      Name="$Name"
      Manufacturer="Local"
      Version="$Version"
      UpgradeCode="$upgradeCode"
      Scope="perUser">
    <MajorUpgrade DowngradeErrorMessage="A newer version is already installed." />
    <MediaTemplate EmbedCab="yes" />

    <StandardDirectory Id="LocalAppDataFolder">
      <Directory Id="INSTALLFOLDER" Name="$Name" />
    </StandardDirectory>

    <Feature Id="Main" Title="$Name" Level="1">
      <Component Id="Comp_$safeId" Guid="$compGuid" Directory="INSTALLFOLDER">
        <File Id="File_$safeId" Source="$fileName" KeyPath="yes" />
      </Component>
    </Feature>

    <CustomAction Id="SetLaunchTarget" Property="WixShellExecTarget" Value="[INSTALLFOLDER]$fileName" Execute="immediate" />
    <CustomAction
        Id="LaunchExe"
        BinaryRef="Wix4UtilCA_X64"
        DllEntry="WixShellExec"
        Impersonate="yes"
        Return="check"
        Execute="immediate" />

    <InstallExecuteSequence>
      <Custom Action="SetLaunchTarget" After="InstallFinalize" Condition="NOT REMOVE" />
      <Custom Action="LaunchExe" After="SetLaunchTarget" Condition="NOT REMOVE" />
    </InstallExecuteSequence>
  </Package>
</Wix>
"@
    $wxsPath = Join-Path $work 'Product.wxs'
    Set-Content -LiteralPath $wxsPath -Value $wxs -Encoding UTF8

    $built = Join-Path $work 'out.msi'
    Push-Location $payloadDir
    try {
        & $wix build $wxsPath -o $built -arch x64 -ext $utilExt
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path $built)) {
            throw "wix build failed (exit $LASTEXITCODE)"
        }
    }
    finally {
        Pop-Location
    }

    $outDir = Split-Path -Parent $Out
    if ($outDir -and -not (Test-Path $outDir)) {
        New-Item -ItemType Directory -Path $outDir | Out-Null
    }
    Copy-Item -LiteralPath $built -Destination $Out -Force
    $extractTo = Join-Path $env:LOCALAPPDATA $Name
    Write-Host "OK: $Out"
    Write-Host "Install → $extractTo\$fileName  (+ auto-run via ShellExecute)"
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
