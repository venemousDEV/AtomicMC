<#
.SYNOPSIS
Writes SHA256SUMS.txt next to a built installer.

.DESCRIPTION
Takes the path to an AtomicMC installer and writes SHA256SUMS.txt in the same
folder, in the usual sha256sum format:

    <lowercase SHA-256 hash>  <file name>

Publish SHA256SUMS.txt with the installer on the GitHub Releases page so
people can check the file they downloaded. On this machine, compare it with:

    certutil -hashfile <file> SHA256

.PARAMETER InstallerPath
Path to the installer file to hash.

.EXAMPLE
.\scripts\release-hash.ps1 .\src-tauri\target\release\bundle\nsis\atomicmc_0.1.0_x64-setup.exe
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$InstallerPath
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $InstallerPath -PathType Leaf)) {
    Write-Error "Installer not found: $InstallerPath"
    exit 1
}

$file = Get-Item -LiteralPath $InstallerPath
$hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
$line = "$hash  $($file.Name)"
$outPath = Join-Path $file.DirectoryName 'SHA256SUMS.txt'

# UTF-8 without a byte order mark and plain line endings, so the file reads
# the same in Notepad, in PowerShell and on other machines.
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($outPath, $line + "`n", $utf8NoBom)

Write-Output $line
Write-Output "Wrote $outPath"
