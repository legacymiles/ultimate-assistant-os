#Requires -Version 5.1
<#
.SYNOPSIS
    Keep bighomieai.com reachable while this PC is on.

.DESCRIPTION
    Thin wrapper kept for compatibility: the real work lives in start-site.ps1,
    which runs on Windows PowerShell 5.1 (this PC has no PowerShell 7, and the
    previous version of this file would fail with "#Requires -Version 7").

    Two pieces have to be running: the Next.js server on 127.0.0.1:3000, and the
    cloudflared tunnel that publishes it. start-site.ps1 starts whichever is down
    and leaves the already-running one alone, so it is safe to run repeatedly.

    Cloudflare Tunnel is the only path in - the app stays bound to loopback and
    no router ports are forwarded.

    Stop the site:   Stop-Process -Name cloudflared, node
    Check it:        Get-NetTCPConnection -LocalPort 3000 -State Listen
                     Get-Process cloudflared
    Logs:            .\logs\site.out.log, .\logs\tunnel.err.log

.NOTES
    Stopgap only. The PC must be awake: sleep or shutdown takes the site down.
    Cloudflare is the front door - DNS plus the "bighomieai" tunnel.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

$startSite = Join-Path $PSScriptRoot "start-site.ps1"
if (-not (Test-Path $startSite)) {
    throw "start-site.ps1 not found next to this script ($startSite)"
}

& $startSite
