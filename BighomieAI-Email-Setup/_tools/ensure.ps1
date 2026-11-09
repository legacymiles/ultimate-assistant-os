$ErrorActionPreference='Continue'
$dstRoot = "C:\Users\honey\.dsh-browser-profile"
$chrome  = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$tools   = "C:\Users\honey\backups\claude-code-backup-2026-09-17\claude code files\BighomieAI-Email-Setup\_tools"

# 1. Chrome with CDP?
$cdpUp = $false
try { $null = Invoke-RestMethod "http://127.0.0.1:9222/json/version" -TimeoutSec 4; $cdpUp = $true } catch {}
if(-not $cdpUp){
  foreach($lock in @('SingletonLock','SingletonSocket','SingletonCookie')){ Remove-Item (Join-Path $dstRoot $lock) -Force -ErrorAction SilentlyContinue }
  Start-Process -FilePath $chrome -ArgumentList @(
    "--remote-debugging-port=9222","--remote-allow-origins=*",
    "--user-data-dir=`"$dstRoot`"","--profile-directory=Default",
    "--no-first-run","--no-default-browser-check","--disable-sync","--disable-breakpad",
    "--disable-features=Translate","--window-size=1500,1000",
    "--restore-last-session=false","about:blank"
  ) -RedirectStandardError (Join-Path $dstRoot "launch.err.log") -RedirectStandardOutput (Join-Path $dstRoot "launch.out.log") | Out-Null
  for($i=0;$i -lt 8;$i++){ Start-Sleep -Seconds 2; try { $null = Invoke-RestMethod "http://127.0.0.1:9222/json/version" -TimeoutSec 3; $cdpUp=$true; break } catch {} }
  Write-Output "watchdog: chrome relaunched (cdp=$cdpUp)"
}

# 2. Driver on 9333?
$drvUp = $false
try { $null = Invoke-RestMethod "http://127.0.0.1:9333/ping" -TimeoutSec 4; $drvUp = $true } catch {}
if(-not $drvUp){
  Start-Process -FilePath "C:\Program Files\nodejs\node.exe" -ArgumentList "`"$tools\driver.mjs`"" -WorkingDirectory "C:\Users\honey\node_modules" -RedirectStandardOutput "$tools\driver.log" -RedirectStandardError "$tools\driver.err.log" -WindowStyle Hidden | Out-Null
  for($i=0;$i -lt 6;$i++){ Start-Sleep -Seconds 1; try { $null = Invoke-RestMethod "http://127.0.0.1:9333/ping" -TimeoutSec 3; $drvUp=$true; break } catch {} }
  Write-Output "watchdog: driver relaunched (up=$drvUp)"
}
if($cdpUp -and $drvUp){ Write-Output "watchdog: both up" }
