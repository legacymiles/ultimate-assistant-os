# Make gflow image start by itself when this PC signs in to Windows.
#
#   powershell -ExecutionPolicy Bypass -File tools\jarvis-flow\install-autostart.ps1
#
# It puts one shortcut, "gflow image.lnk", in the Startup folder, pointing at
# start-hidden.vbs in THIS folder. Run it from the checkout that should own
# gflow (the main one, C:\Users\honey\Projects\ultimate-assistant-os) — never
# from a worktree, which gets cleaned up and would take the shortcut with it.
# Safe to run again: it re-points the shortcut and starts nothing twice.
# -Remove takes the shortcut away.
param([switch]$Remove)

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$startup = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Startup"
$lnk = Join-Path $startup "gflow image.lnk"

if ($Remove) {
  if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host "Removed $lnk" } else { Write-Host "No gflow shortcut to remove." }
  exit 0
}

if ($here -match "\\\.claude\\worktrees\\") {
  Write-Error "This is a worktree ($here). Run it from the main checkout so the shortcut outlives the worktree."
  exit 1
}

$vbs = Join-Path $here "start-hidden.vbs"
if (-not (Test-Path $vbs)) { Write-Error "start-hidden.vbs is missing from $here"; exit 1 }

$sh = New-Object -ComObject WScript.Shell
$s = $sh.CreateShortcut($lnk)
$s.TargetPath = Join-Path $env:SystemRoot "System32\wscript.exe"
$s.Arguments = "`"$vbs`""
$s.WorkingDirectory = $here
$s.WindowStyle = 1
$s.Description = "gflow image - Nano Banana through Google Flow, on 127.0.0.1:3392"
$s.Save()
Write-Host "gflow will start at sign-in: $lnk -> $vbs"
