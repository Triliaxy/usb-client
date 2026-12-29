param([string]$Zip = 'out\USB-Client-win-x64.zip')
$ErrorActionPreference = 'Stop'
if ((Get-Process 'USB Client' -ErrorAction SilentlyContinue)) {
    throw 'Close the client before this test.'
}
$base = Join-Path $env:TEMP ('USB smoke clé ! ' + [guid]::NewGuid().ToString('N').Substring(0,8))
if ((Test-Path $base) -or (Test-Path 'V:\')) {
    throw 'Expected an empty sandbox.'
}
$watch=@("$env:USERPROFILE\.t3\userdata", "$env:APPDATA\t3code-v2", 'HKCU:\Software\Classes\t3code') | Where-Object {!(Test-Path -LiteralPath $_)}
$folder = Join-Path $base 'USB-Client'
[void][IO.Directory]::CreateDirectory($base)
tar.exe -xf $Zip -C $base
if ($LASTEXITCODE -ne 0) {throw 'Extraction failed'}
if (@(Get-ChildItem "$folder\Data" -Force).Count) {throw 'Non-empty Data'}
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes

function Get-TestWindow {
    $p = Get-Process -Name 'USB Client' -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | Select-Object -First 1
    if (!$p -or !$p.Path.StartsWith("$folder\")) {throw 'Unexpected window'}
    return $p
}
function Get-TestControls {
    $p = Get-TestWindow
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
    $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
}
function Wait-TestWindow([string]$expected) {
    for ($i=0; $i -lt 40; $i++) {
        try {
            $labels = (Get-TestControls | ForEach-Object {$_.Current.Name}) -join ' | '
            if ($labels -match $expected) {return}
        } catch { }
        Start-Sleep -Milliseconds 500
    }
    throw "Timeout waiting for $expected"
}
function Submit-TestValue([string]$value) {
    $controls = Get-TestControls
    $edits = @($controls | Where-Object {$_.Current.IsPassword})
    if ($edits.Count -lt 1) {throw 'Missing password field'}
    foreach ($edit in $edits) {
        $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($value)
    }
    $button = $controls | Where-Object {$_.Current.AutomationId -eq 'submit'} | Select-Object -First 1
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}
function Close-TestWindow {
    $p = Get-TestWindow
    if (!$p.CloseMainWindow() -or !$p.WaitForExit(12000)) {throw 'Closing failed'}
}
function Assert-Isolation {
    $processes = @(Get-Process 'USB Client')
    $listeners = @(Get-NetTCPConnection -State Listen | Where-Object OwningProcess -in $processes.Id)
    if ($listeners.Count) {throw 'Persistent listener'}
    if (Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -in $processes.Id -and $_.Name -in @("wsl.exe","node.exe","t3-resource-monitor.exe") }) {throw 'Unexpected helper'}
    foreach ($file in @("$folder\Data\userdata\statev2.sqlite", "$folder\Data\userdata\userdata",
        "$folder\Data\userdata\state.sqlite") + @($watch)) {
        if (Test-Path -LiteralPath $file) {throw "Unexpected state $file"}
    }
}
$env:ELECTRON_RUN_AS_NODE = '1'
$env:T3CODE_HOME = "$env:USERPROFILE\.t3"
$env:T3CODE_PORTABLE = 'false'
Start-Process -FilePath "$folder\launch.bat" -WindowStyle Hidden
Wait-TestWindow 'Confirmation'
Start-Process -FilePath "$folder\launch.bat" -WindowStyle Hidden
Start-Sleep -Seconds 3
if (@(Get-Process 'USB Client' | Where-Object MainWindowTitle).Count -ne 1) {throw 'Concurrent prompts'}
$synthetic = [guid]::NewGuid().ToString()
Submit-TestValue $synthetic
Wait-TestWindow 'Open Environments|Ouvrir (les )?environnements'
Assert-Isolation
Close-TestWindow
$settings = Get-Content "$folder\Data\userdata\desktop-settings.json" -Raw | ConvertFrom-Json
if ($settings.localEnvironmentEnabled -ne $false) {throw 'Local execution enabled'}
$before = (Get-FileHash "$folder\Data\portable-vault.json").Hash
subst.exe V: $base
if ($LASTEXITCODE) {throw 'Could not change drive letter'}
$folder = 'V:\USB-Client'
Start-Process -FilePath "$folder\launch.bat" -WindowStyle Hidden
Wait-TestWindow 'Saisis la phrase secrète'
Submit-TestValue 'wrong synthetic input'
Wait-TestWindow 'Phrase incorrecte'
if ((Get-FileHash "$folder\Data\portable-vault.json").Hash -ne $before) {throw 'Vault changed'}
Submit-TestValue $synthetic
Wait-TestWindow 'Open Environments|Ouvrir (les )?environnements'
Assert-Isolation
Close-TestWindow
subst.exe V: /D
'PASS - prompt, concurrency, desktop, isolation, restart, wrong phrase, drive letter, clean quit'
