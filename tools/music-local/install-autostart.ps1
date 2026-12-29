# Make the music studio start by itself when this PC signs in to Windows.
#
#   powershell -ExecutionPolicy Bypass -File tools\music-local\install-autostart.ps1
#
# Puts one shortcut, "Jarvis music studio.lnk", in the Startup folder, pointing at
# start-hidden.vbs in THIS folder. Run it from the main checkout
# (C:\Users\honey\Projects\ultimate-assistant-os), never from a worktree, which
# gets cleaned up and would take the shortcut with it.
# Safe to run again: it re-points the shortcut. -Start also starts it now
# (a second copy exits quietly). -Remove takes the shortcut away.
param([switch]$Remove, [switch]$Start)

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$startup = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Startup"
$lnk = Join-Path $startup "Jarvis music studio.lnk"

if ($Remove) {
  if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host "Removed $lnk" } else { Write-Host "No music studio shortcut to remove." }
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
$s.Description = "Jarvis music studio - Mashup, Remix, Sample and Song on 127.0.0.1:3393"
$s.Save()
Write-Host "The music studio will start at sign-in: $lnk -> $vbs"

if ($Start) {
  Start-Process -FilePath (Join-Path $env:SystemRoot "System32\wscript.exe") -ArgumentList "`"$vbs`""
  Write-Host "Started. Log: $(Join-Path $here 'out\music-local.log')"
}
