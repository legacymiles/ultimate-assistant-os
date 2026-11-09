#Requires -Version 5.1
<#
.SYNOPSIS
    Bring bighomieai.com back up, and keep it up.

.DESCRIPTION
    Two pieces have to be running for the domain to answer:

      1. the Next.js standalone server on 127.0.0.1:3000  (scripts/run-site.cjs)
      2. the cloudflared tunnel that publishes it         (tunnel "bighomieai")

    Both are started only when they are not already up, so this is safe to run
    from a logon trigger, a watchdog, or by hand.

    This replaces scripts/serve-public.ps1, which requires PowerShell 7 and so
    cannot run on this PC (it only has Windows PowerShell 5.1). It also stops
    relying on the launcher probing with -SkipHttpErrorCheck, a PowerShell 7
    switch.

.NOTES
    Stop the site:  Stop-Process -Name cloudflared, node
    Check it:       Get-NetTCPConnection -LocalPort 3000 -State Listen
                    Get-Process cloudflared
    Logs:           .\logs\site.out.log, .\logs\tunnel.err.log
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

$repo   = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $repo "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Test-Port([int] $Port) {
    return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

# --- the app -----------------------------------------------------------------
if (Test-Port 3000) {
    Write-Host "app already listening on 127.0.0.1:3000"
}
else {
    # The live Jarvis now runs from the clean main checkout in Projects, not
    # from this folder's old .next/standalone (that build predates Jarvis).
    # start-live-site.cmd starts `next dev` there on 127.0.0.1:3000.
    $launcher = "C:\Users\honey\Projects\uaos-port\start-live-site.cmd"
    if (-not (Test-Path $launcher)) {
        throw "live site launcher not found at $launcher"
    }

    Start-Process -FilePath $launcher `
        -WorkingDirectory (Split-Path -Parent $launcher) `
        -WindowStyle Hidden

    Write-Host "started app from the fixed main checkout (uaos-port)"
    Start-Sleep -Seconds 10
}

# --- the tunnel --------------------------------------------------------------
$cloudflared = Join-Path $env:USERPROFILE "cloudflared\cloudflared.exe"
if (-not (Test-Path $cloudflared)) {
    $cloudflared = Join-Path $env:LOCALAPPDATA "cloudflared\cloudflared.exe"
}
if (-not (Test-Path $cloudflared)) {
    throw "cloudflared.exe not found (looked in %USERPROFILE%\cloudflared and %LOCALAPPDATA%\cloudflared)"
}

$tunnelConfig = Join-Path $env:USERPROFILE ".cloudflared\config.yml"

if (@(Get-Process cloudflared -ErrorAction SilentlyContinue).Count -gt 0) {
    Write-Host "cloudflared already running"
}
else {
    Start-Process -FilePath $cloudflared `
        -ArgumentList "tunnel", "--config", $tunnelConfig, "run", "bighomieai" `
        -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logDir "tunnel.out.log") `
        -RedirectStandardError  (Join-Path $logDir "tunnel.err.log")

    Write-Host "started cloudflared tunnel (logs\tunnel.err.log)"
    Start-Sleep -Seconds 5
}

# --- report ------------------------------------------------------------------
try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:3000/login" -TimeoutSec 15 -UseBasicParsing
    Write-Host "origin http://127.0.0.1:3000/login -> $($response.StatusCode)"
}
catch {
    Write-Warning "origin did not answer: $($_.Exception.Message)"
}
