# Jarvis Handoff Notes — bighomieai.com

Condensed context for an agent picking this up later. Facts only.

## Canonical identifiers
```
domain            bighomieai.com
cloudflare_zone   9fdd8c5a70f9518ecbed9e7c056d7acf
cloudflare_acct   f494ff1c8fbf76ee945237a9009398fc
cloudflare_user   Jackstaxx25@gmail.com
zoho_new_org_id   945498037
zoho_new_userid   945499610
zoho_new_login    support@bighomieai.com  (primary)
zoho_new_login2   xyzprocess1889@gmail.com (secondary)
zoho_old_userid   800584659
zoho_old_login    henrybanks305@gmail.com
zoho_old_org_id   800582222
zoho_old_admin    henrybanks305@gmail.com
mailbox           support@bighomieai.com
dkim_selector     zmail
verification_code zb94090621
nameservers       bailey.ns.cloudflare.com, yoxall.ns.cloudflare.com
```

## State as of 2026-11-04 13:46
- Cloudflare zone: 7 records (3 MX, 4 TXT). No A/AAAA — no website.
- Zoho org "Bighomie AI": Mail Free, 1 domain, 1 user, status Completed.
- All auth passing in Gmail headers: spf=pass dkim=pass dmarc=pass.
- Inbound and outbound both proven.

## Invariants — do not break these
1. Exactly ONE `v=spf1` TXT at `@`. A second one breaks SPF entirely.
2. Exactly ONE DMARC TXT at `_dmarc`.
3. MX must be 10/20/50 to mx/mx2/mx3.zoho.com. Cloudflare Email Routing must
   stay DISABLED (it would add conflicting MX).
4. `zmail._domainkey` is a 410-char TXT. Editing it invalidates signatures.
5. Zoho Mail Free = 1 domain per org. Do not add a third domain to either org.

## Identity isolation (VERIFIED)
Account A (945499610) and Account B (800584659) are separate Zoho accounts.
Signed into A: legacymiles.com, kato@, lavonta@ all invisible. No interference.
Legacy org mail is handled by GOOGLE WORKSPACE (MX SMTP.GOOGLE.com), not Zoho.
Legacy SPF is malformed: `include:_://google.com` should be `include:_spf.google.com`.

## Known open items| Item | Severity | Detail |
|------|----------|--------|
| DMARC is p=none | low | Intentional. Move to p=quarantine after 2-4 weeks of clean reports. |
| No website/A record | none | Apex has no A/AAAA. Add later if a site is wanted. |
| legacymiles.com "reverify ownership" | medium | Pre-existing. Its MX and SPF are 0/1 — that domain's mail auth is broken. |
| legacymiles.com DNS not on Cloudflare | info | Registrar shows External. Fix wherever it lives. |
| App password for phone/desktop | low | Needed only for IMAP/SMTP clients. |

## Fast commands

Check DNS health:
```powershell
Resolve-DnsName bighomieai.com -Type MX -Server 1.1.1.1
Resolve-DnsName bighomieai.com -Type TXT -Server 1.1.1.1
Resolve-DnsName zmail._domainkey.bighomieai.com -Type TXT -Server 1.1.1.1
Resolve-DnsName _dmarc.bighomieai.com -Type TXT -Server 1.1.1.1
```

Verify zone from Cloudflare (needs browser session):
```
GET /api/v4/zones/9fdd8c5a70f9518ecbed9e7c056d7acf/dns_records
```
Same-origin fetch from dash.cloudflare.com; external api.cloudflare.com is CORS-blocked.

## Automation harness left on this machine
- `_tools\driver.mjs` — Node HTTP server on 127.0.0.1:9333 driving Chrome over CDP.
  Actions: status, goto, newtab, shot, shotOn, eval, evalOn, text, click, fill,
  type, press, links, gotold.
- `_tools\dsh.ps1` — PowerShell helper (dot-source; needs ExecutionPolicy Bypass).
- `_tools\ensure.ps1` — watchdog: relaunches Chrome :9222 and driver if dead.
- Chrome profiles: `.dsh-browser-profile` (:9222), `.dsh-browser-iso` (:9223),
  `.dsh-browser-mail` (:9224), all under `C:\Users\honey\`.
- Playwright at `C:\Users\honey\node_modules\playwright`.

Chrome debug windows are ephemeral and close between commands. Run
`_tools\ensure.ps1` before driving the browser in a new turn.

## Gotchas discovered
- Gmail blocks innerHTML via Trusted Types. Use `document.execCommand('insertText')`.
- Gmail's Send button stays `.T-I-JE` (disabled) with JS-injected content.
  Real keystrokes work; synthetic events often do not.
- Zoho admin console is a hash-router. DKIM is at
  `#domains/<domain>/emailConfig/dkim`, not `#domains/dkim`.
- Zoho custom select menus need real `.click()` on `[role=menuitemradio]` divs.
- Zoho webmail body editor is a same-origin iframe: `iframe.ze_area`.
- Zoho OTP expires in 15 minutes. Do signup -> read mail -> enter OTP in ONE run.

## Do not
- Do not enter payment details for Zoho without explicit user approval.
- Do not delete legacymiles.com or its users.
- Do not enable Cloudflare Email Routing on bighomieai.com.
- Do not paste passwords into chat; they live in `05 - Logins and Access`.


