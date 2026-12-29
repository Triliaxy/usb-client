param([string]$Zip='out\USB-Client-win-x64.zip')
$ErrorActionPreference='Stop'
$root=Join-Path $env:TEMP ('USB swap '+[guid]::NewGuid().ToString('N'))
$stage=Join-Path $root '.usb-update-Ab123Z'
[void][IO.Directory]::CreateDirectory($stage)
[void][IO.Directory]::CreateDirectory("$root\App\resources")
[void][IO.Directory]::CreateDirectory("$root\Data")
[IO.File]::WriteAllText("$root\App\resources\portable-v1",'old')
[IO.File]::WriteAllText("$root\Data\dummy",'synthetic')
[IO.File]::WriteAllText("$root\launch.bat","@echo off`r`nexit /b 0`r`n")
Copy-Item -LiteralPath 'client/apply.ps1' -Destination "$stage\apply.ps1"
Copy-Item -LiteralPath $Zip -Destination "$stage\release.zip"
$hash=(Get-FileHash -LiteralPath $Zip).Hash
$tag=$env:USB_TAG
if (!$tag) {throw 'Specify USB_TAG'}
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "$stage\apply.ps1" -Expected $hash -Tag $tag -ParentProcess 2147483647 -TestMode
if ($LASTEXITCODE) {throw 'Replacement helper failed'}
if (!(Test-Path -LiteralPath "$root\App\USB Client.exe") -or
    (Get-Content -LiteralPath "$root\Data\dummy" -Raw) -ne 'synthetic' -or
    @(Get-ChildItem -LiteralPath "$root\Data" -Force).Count -ne 1 -or
    @(Get-ChildItem -LiteralPath $root -Directory -Filter 'App.previous-*').Count -ne 1) {throw 'Swap did not preserve the old version and data'}
'PASS - App replaced, backup and synthetic Data intact'
