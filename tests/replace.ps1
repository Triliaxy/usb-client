param([string]$Zip='out\USB-Client-win-x64.zip')
$ErrorActionPreference='Stop'
$root=Join-Path $env:TEMP ('USB swap clé ! '+[guid]::NewGuid().ToString('N').Substring(0,8))
$stage=Join-Path $root '.usb-update-Ab123Z'
[void][IO.Directory]::CreateDirectory($stage)
[void][IO.Directory]::CreateDirectory("$root\Data")
[IO.File]::WriteAllText("$root\Data\dummy",'synthetic')
[IO.File]::WriteAllText("$root\launch.bat",'@echo restarted>"%~dp0restarted.txt"')
Copy-Item -LiteralPath $Zip -Destination "$stage\release.zip"
$hash=(Get-FileHash -LiteralPath $Zip).Hash
$tag=$env:USB_TAG
if (!$tag) {throw 'Specify USB_TAG'}
# Run the actual Electron-to-PowerShell handoff, including shutdown, with the
# packaged runtime and a throwaway entry point. Calling apply.ps1 directly can
# pass even when the child process never survives the desktop's exit.
tar.exe -xf $Zip -C $root 'USB-Client/App'
if ($LASTEXITCODE) {throw 'Extraction failed'}
[IO.Directory]::Move("$root\USB-Client\App","$root\App")
$resources=Join-Path $root 'App\resources'
[IO.File]::Move("$resources\app.asar","$root\original.asar")
[void][IO.Directory]::CreateDirectory("$resources\app")
Copy-Item -LiteralPath 'client/update.cjs','client/release.cjs' -Destination "$resources\app"
[IO.File]::WriteAllText("$resources\app\package.json",'{"name":"usb-test","main":"index.cjs"}')
[IO.File]::WriteAllText("$resources\app\index.cjs",@'
const {app}=require('electron');
const path=require('node:path');
const root=path.dirname(path.dirname(process.execPath));
app.setPath('userData',path.join(root,'tmp-user'));
app.setPath('sessionData',path.join(root,'tmp-user'));
app.whenReady().then(()=>{
  const item=require('./item.json');
  require('./update.cjs').scheduleInstall(app,path.join(root,'.usb-update-Ab123Z'),item);
  app.quit();
}).catch(()=>app.exit(1));
'@)
[void][IO.Directory]::CreateDirectory("$root\tmp-user")
[IO.File]::WriteAllText("$resources\app\item.json",(@{tag=$tag;hash=$hash} | ConvertTo-Json -Compress))
# Match launch.bat when PowerShell is itself running inside Electron.
$env:ELECTRON_RUN_AS_NODE=$null
$env:NODE_OPTIONS=$null
$env:NODE_PATH=$null
$process=Start-Process -FilePath "$root\App\USB Client.exe" -WorkingDirectory "$root\App" -WindowStyle Hidden -PassThru
if (!$process.WaitForExit(30000) -or $process.ExitCode) {throw 'Electron did not schedule the installer'}
$deadline=[DateTime]::UtcNow.AddSeconds(90)
while (!(Test-Path -LiteralPath "$root\restarted.txt")) {
    if ([DateTime]::UtcNow -gt $deadline) {throw 'Replacement helper did not restart the launcher'}
    Start-Sleep -Milliseconds 250
}
if ((Get-FileHash -LiteralPath "$root\App\resources\app.asar").Hash -ne (Get-FileHash -LiteralPath "$root\original.asar").Hash -or
    (Get-Content -LiteralPath "$root\Data\dummy" -Raw) -ne 'synthetic' -or
    @(Get-ChildItem -LiteralPath "$root\Data" -Force).Count -ne 1 -or
    @(Get-ChildItem -LiteralPath $root -Directory -Filter 'App.previous-*').Count -ne 1) {throw 'Swap did not preserve the old version and data'}
'PASS - Electron exit, App replacement, previous build, synthetic Data and launcher restart'
