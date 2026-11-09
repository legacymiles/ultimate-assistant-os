#Requires -Version 5.1
<#
.SYNOPSIS
    Rebuild the site and restart it.

.DESCRIPTION
    The site runs from .next/standalone (see scripts/run-site.cjs), which only
    exists when the build has NEXT_STANDALONE=1. Running `npm run build` by hand
    without that variable produces a Vercel-style build that the local server
    cannot start from.

    This script does the three steps that have to happen together:

      1. build with NEXT_STANDALONE=1
      2. stop whatever is serving 127.0.0.1:3000
      3. start it again through start-site.ps1

    The running server holds files open inside .next, so the old one is stopped
    before the build rather than after: on Windows a build over a live .next
    corrupts it.

    Expect roughly two minutes of the site answering 502 while this runs.

.NOTES
    Keep this file ASCII-only. Windows PowerShell 5.1 reads .ps1 as ANSI, so a
    UTF-8 em dash inside a string can be parsed as a closing quote and break it.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

function Stop-Site {
    $listeners = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
    foreach ($listener in $listeners) {
        if ($listener.OwningProcess) {
            Write-Host "stopping pid $($listener.OwningProcess)"
            Stop-Process -Id $listener.OwningProcess -Force -ErrorAction SilentlyContinue
        }
    }
    Start-Sleep -Seconds 3
}

Write-Host "stopping the running server"
Stop-Site

$env:NEXT_STANDALONE = "1"
Write-Host "building (NEXT_STANDALONE=1)"
npm.cmd run build
if ($LASTEXITCODE -ne 0) {
    throw "build failed. The site is still down; fix the error above and re-run this script."
}

Write-Host "starting the site again"
& (Join-Path $PSScriptRoot "start-site.ps1")
