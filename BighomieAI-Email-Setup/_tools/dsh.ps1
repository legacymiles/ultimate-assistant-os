# Browser driver helper (multi-window). Dot-source: . "$tools\dsh.ps1"
$script:DRIVER = "http://127.0.0.1:9333/cmd"
$script:BASE = "C:\Users\honey\backups\claude-code-backup-2026-09-17\claude code files\BighomieAI-Email-Setup"

function Send-Cmd {
  param([hashtable]$Cmd)
  $json = $Cmd | ConvertTo-Json -Depth 8 -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  try {
    $r = Invoke-WebRequest -Uri $script:DRIVER -Method Post -Body $bytes -ContentType "application/json; charset=utf-8" -TimeoutSec 120 -UseBasicParsing
    return ($r.Content | ConvertFrom-Json)
  } catch {
    $resp = $_.Exception.Response
    if($resp){
      $sr = New-Object System.IO.StreamReader($resp.GetResponseStream())
      $body = $sr.ReadToEnd()
      try { return ($body | ConvertFrom-Json) } catch { return [pscustomobject]@{ ok=$false; error=$body } }
    }
    return [pscustomobject]@{ ok=$false; error=$_.Exception.Message }
  }
}
function Go { param([string]$Url,[int]$Settle=2500,[int]$Port=9222) Send-Cmd @{ action='goto'; url=$Url; settle=$Settle; port=$Port } }
function Shot { param([string]$Name,[string]$Sub='02 - Cloudflare\Screenshots',[int]$Settle=0,[int]$Port=9222)
  $p = Join-Path $script:BASE (Join-Path $Sub $Name)
  Send-Cmd @{ action='shot'; path=$p; settle=$Settle; port=$Port } }
function Txt { param([string]$Selector='body',[int]$Port=9222) Send-Cmd @{ action='text'; selector=$Selector; port=$Port } }
function Js { param([string]$Code,[int]$Port=9222) Send-Cmd @{ action='eval'; js=$Code; port=$Port } }
function Click { param([string]$Selector,[int]$Settle=1500,[bool]$Force=$false,[int]$Port=9222) Send-Cmd @{ action='click'; selector=$Selector; settle=$Settle; force=$Force; port=$Port } }
function Fill { param([string]$Selector,[string]$Value,[int]$Port=9222) Send-Cmd @{ action='fill'; selector=$Selector; value=$Value; port=$Port } }
function St { param([int]$Port=9222) Send-Cmd @{ action='status'; port=$Port } }
function Links { param([int]$Port=9222) Send-Cmd @{ action='links'; port=$Port } }
