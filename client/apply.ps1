# Windows PowerShell 5.1. Called from a unique directory next to App.
param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{64}$')][string]$Expected,
    [Parameter(Mandatory)][ValidatePattern('^usb-v[0-9]+\.[0-9]+\.[0-9]+-r[0-9]+$')][string]$Tag,
    [Parameter(Mandatory)][int]$ParentProcess,
    [switch]$TestMode
)
$ErrorActionPreference='Stop'
$root=Split-Path -LiteralPath $PSScriptRoot
# The launcher runs from App. Release the inherited directory handle before moving it.
Set-Location -LiteralPath $root
[Environment]::CurrentDirectory=$root
$zip=Join-Path $PSScriptRoot 'release.zip'
$target=Join-Path $root 'App'
$backup=Join-Path $root ('App.previous-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$next=Join-Path $PSScriptRoot 'new'
$launcher=Join-Path $root 'launch.bat'
$lock=$null
try {
    if ((Split-Path $PSScriptRoot -Leaf) -notmatch '^\.usb-update-[A-Za-z0-9]{6}$') {throw 'Invalid staging area'}
    if (!(Test-Path -LiteralPath "$target\resources\portable-v1") -or !(Test-Path -LiteralPath $launcher)) {throw 'Not a portable installation'}
    $lock=[IO.File]::Open((Join-Path $root '.usb-install.lock'),'OpenOrCreate','ReadWrite','None')
    $process=Get-Process -Id $ParentProcess -ErrorAction SilentlyContinue
    if ($process -and !$process.WaitForExit(90000)) {throw 'Close the application'}
    # GUI launches may not inherit Windows PowerShell's module search path.
    Import-Module -Name "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1"
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $Expected) {throw 'Wrong checksum'}
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive=[IO.Compression.ZipFile]::OpenRead($zip)
    try {
        $limit=0L
        foreach ($entry in $archive.Entries) {
            $name=$entry.FullName.Replace('\','/')
            if (!$name.StartsWith('USB-Client/App/',[StringComparison]::Ordinal)) {continue}
            $limit+=$entry.Length
            if ($limit -gt 3GB) {throw 'Size limit'}
            $suffix=$name.Substring(15)
            if (!$suffix -or $suffix.EndsWith('/')) {continue}
            if ($suffix -match '(^|/)\.{1,2}(/|$)|:|^/|[. ](/|$)') {throw 'Invalid path'}
            $dest=[IO.Path]::GetFullPath([IO.Path]::Combine($next,$suffix))
            if (!$dest.StartsWith($next+'\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Invalid path'}
            [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$dest,$false)
        }
    } finally { $archive.Dispose() }
    $version=Get-Content -LiteralPath "$next\resources\version.json" -Raw | ConvertFrom-Json
    if ($version.tag -cne $Tag -or !(Test-Path -LiteralPath "$next\USB Client.exe") -or
        (Get-FileHash -LiteralPath "$next\resources\app.asar").Hash -ne (Get-Content -LiteralPath "$next\resources\portable-v1" -Raw).Trim()) {throw 'Invalid portable build'}
    if (Get-Process 'USB Client' -ErrorAction SilentlyContinue | Where-Object Path -eq "$target\USB Client.exe") {throw 'Client is still running'}
    [IO.Directory]::Move($target,$backup)
    try {
        [IO.Directory]::Move($next,$target)
        Start-Process -FilePath $launcher -WorkingDirectory $root -WindowStyle Hidden
    } catch {
        if ([IO.Directory]::Exists($target)) { [IO.Directory]::Move($target,$next) }
        [IO.Directory]::Move($backup,$target)
        throw
    }
    [IO.File]::Delete($zip)
    [IO.File]::Delete($PSCommandPath)
    try { [IO.Directory]::Delete($PSScriptRoot,$false) } catch {}
} catch {
    if ($TestMode) {throw}
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show("Echec de la mise a jour. Conserver Data et relancer launch.bat. Si App manque, restaurer le dossier App.previous.","USB Client")
    exit 1
} finally {
    if ($lock) {$lock.Dispose()}
}
