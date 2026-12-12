<#
.SYNOPSIS
  Build a clean per-user preview ZIP using an existing UCRT64 host and Electron application.
.DESCRIPTION
  Only copy known runtime assets. Never package the host's config, logs, certificates or app data.
#>
param(
  [string] $Build = "$PSScriptRoot\..\cmake-build-windows",
  [string] $Desktop = "$PSScriptRoot\..\desktop\release\win-unpacked",
  [string] $Runtime = "C:\msys64\ucrt64\bin",
  [string] $Output = "$PSScriptRoot\..\cmake-build-windows\Lighten012-Sunshine-Windows-x64-preview.zip"
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath "$PSScriptRoot\..").Path
if (Test-Path -LiteralPath $Output) { throw 'Choose a new archive path.' }
if (!(Test-Path -LiteralPath "$Desktop\Lighten012-Sunshine.exe")) { throw 'Build the desktop application first.' }
$staging = Join-Path $Build ("portable-" + [guid]::NewGuid().ToString("N"))
$package = Join-Path $staging 'Lighten012-Sunshine'
$assets = Join-Path $package 'assets'
New-Item -ItemType Directory -Path $assets | Out-Null
Copy-Item -LiteralPath "$Build\sunshine.exe", "$Runtime\zlib1.dll", "$root\LICENSE", "$root\NOTICE", "$root\README.md", "$root\PROTOCOL.md" -Destination $package
Copy-Item -LiteralPath "$root\src_assets\windows\assets\apps.json" -Destination $assets
Copy-Item -LiteralPath "$root\src_assets\windows\assets\shaders" -Recurse -Destination $assets
Copy-Item -Path "$root\src_assets\common\assets\*.png" -Destination $assets
Copy-Item -LiteralPath $Desktop -Destination "$package\desktop" -Recurse
Copy-Item -LiteralPath "$root\scripts\Lighten012-Sunshine.cmd" -Destination $package
if (Get-ChildItem -LiteralPath $package -Recurse -File | Where-Object { $_.Name -match '(\.(key|pfx|pem|log|conf)|lighten-(clients|access)\.json)$' }) {
  throw 'Unexpected profile data in the portable bundle.'
}
& tar.exe -a -cf $Output -C $staging Lighten012-Sunshine
if ($LASTEXITCODE -ne 0) { throw 'ZIP creation failed.' }
Get-FileHash -LiteralPath $Output -Algorithm SHA256
