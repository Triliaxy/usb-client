$ErrorActionPreference='Stop'
if ($env:USB_VERSION -notmatch '^\d+\.\d+\.\d+$' -or $env:SETUP_SHA -notmatch '^[a-f0-9]{64}$') {throw 'Invalid target'}
$base='https://github.com/pingdotgg/t3code/releases/download/v' + $env:USB_VERSION
$setup='T3-Code-' + $env:USB_VERSION + '-x64.exe'
[void][IO.Directory]::CreateDirectory('work')
if (!(Test-Path -LiteralPath 'work/setup.exe')) {
    curl.exe --fail --location --proto '=https' --retry 3 "$base/$setup" --output work/setup.exe
    if ($LASTEXITCODE) {throw 'Installer download failed'}
}
if ((Get-FileHash 'work/setup.exe').Hash -ne $env:SETUP_SHA) {throw 'Windows installer checksum mismatch'}
$signature=Get-AuthenticodeSignature -LiteralPath 'work/setup.exe'
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(?:^|,\s*)CN="?T3 Tools[,]? Inc\.?"?(?:,|$)') {throw 'Check setup publisher'}
7z.exe e work/setup.exe 'app-*.7z' -r -owork/nsis -y
if ($LASTEXITCODE) {throw 'NSIS extraction failed'}
$package=@(Get-ChildItem 'work/nsis/app-*.7z')
if ($package.Count -ne 1) {throw 'Unexpected archive layout'}
7z.exe x $package[0].FullName '-owork/official' -y
if ($LASTEXITCODE) {throw 'Extraction failed'}
