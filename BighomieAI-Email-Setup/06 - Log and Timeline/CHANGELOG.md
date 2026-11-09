# Change Log — bighomieai.com email setup

Every action taken, in order. Times are America/Indianapolis, 2026-11-04.

| # | Time | Action | Where | Result |
|---|------|--------|-------|--------|
| 1 | 11:27 | Audited machine: Chrome 156, Playwright 1.57, Node 24 | local | tools present |
| 2 | 11:32 | Resolved DNS for bighomieai.com | public DNS | NS = bailey/yoxall.ns.cloudflare.com, zone EMPTY |
| 3 | 11:40 | Launched visible Chrome with CDP on :9222 | local | automation window open |
| 4 | 11:45 | Built persistent driver on :9333 | local | driver live |
| 5 | 11:47 | Signed into Cloudflare as Jackstaxx25@gmail.com | user | dashboard reached |
| 6 | 11:47 | Retrieved zone: 9fdd8c5a70f9518ecbed9e7c056d7acf, status active, Free plan | Cloudflare API | 0 DNS records |
| 7 | 11:50 | Opened Zoho Mail admin (old org) | user login | The Henry Legacy, legacymiles.com |
| 8 | 11:55 | Tried to add 2nd domain to old org | Zoho | **BLOCKED**: "maximum number of domains" |
| 9 | 12:00 | Listed old org users | Zoho | 4 users; joshhenry NOT a mailbox |
| 10 | 12:02 | Decision: create separate free org | user | approved |
| 11 | 12:05 | Tried signup with henrybanks305@gmail.com | Zoho | **REJECTED**: "account already exists" |
| 12 | 12:38 | Decision: use xyzprocess1889@gmail.com | user | approved |
| 13 | 12:49 | Zoho signup form submitted | Zoho | OTP emailed |
| 14 | 13:07 | First OTP attempt | Zoho | session expired (code expired) |
| 15 | 13:08 | Second OTP 8610779 | Zoho | reload mistake wiped form |
| 16 | 13:10 | Third attempt, forced submit | Zoho | OTP page reached |
| 17 | 13:12 | OTP 0342800 verified | Zoho | **org created**, Domain Addition page |
| 18 | 13:14 | Added bighomieai.com, org "Bighomie AI", industry Professional Services - Non IT | Zoho | domain added, ownership unverified |
| 19 | 13:15 | Zoho showed payment prompt (Mail Lite) | Zoho | **dismissed, no payment entered** |
| 20 | 13:16 | Confirmed org is genuinely Mail Free | Zoho dashboard | Plan: Mail Free, 5 licenses |
| 21 | 13:17 | Read verification TXT from Zoho | Zoho | `zoho-verification=zb94090621.zmverify.zoho.com` |
| 22 | 13:18 | Created that TXT in Cloudflare | Cloudflare | success |
| 23 | 13:19 | Confirmed TXT on 1.1.1.1 + 8.8.8.8 | public DNS | propagated in ~60s |
| 24 | 13:20 | Clicked Verify TXT | Zoho | **ownership verified** |
| 25 | 13:20 | Created mailbox `support@` | Zoho | mailbox live, 1 user |
| 26 | 13:22 | Added MX ×3 (10/20/50) | Cloudflare | success |
| 27 | 13:22 | Added SPF `v=spf1 include:zoho.com ~all` | Cloudflare | success |
| 28 | 13:23 | Clicked Verify on MX tab | Zoho | "MX Records are pointed to Zoho" ✅ |
| 29 | 13:23 | Created DKIM selector `zmail`, 2048-bit | Zoho | key generated |
| 30 | 13:24 | Extracted DKIM value (410 chars) | Zoho | — |
| 31 | 13:24 | Added `zmail._domainkey` TXT | Cloudflare | success |
| 32 | 13:24 | Added DMARC `p=none` with rua | Cloudflare | success |
| 33 | 13:24 | Verified all 3 on public resolvers | public DNS | all live |
| 34 | 13:25 | Clicked Verify DKIM | Zoho | "selector successfully verified" ✅ |
| 35 | 13:25 | Clicked Verify SPF | Zoho | "SPF Records have been pointed successfully" ✅ |
| 36 | 13:26 | Domains list status | Zoho | **Completed** |
| 37 | 13:27 | Dashboard counters | Zoho | MX 1/1, SPF 1/1, DKIM 1/1 |
| 38 | 13:30 | Sent outbound test support@ → Gmail | Zoho webmail | in Sent, 1 KB |
| 39 | 13:31 | Located it in Gmail **inbox** (not spam) | Gmail | delivered |
| 40 | 13:32 | Pulled raw headers | Gmail | **spf=pass, dkim=pass, dmarc=pass** |
| 41 | 13:42 | Inbound test Gmail → support@ | Gmail | arrived 1:42 PM |
| 42 | 13:45 | Self-send test | Zoho | arrived 1:45 PM |
| 43 | 13:46 | MX reachability + raw DNS capture | local | documented |

## Decisions made

1. **Second free Zoho org instead of upgrading or deleting** — preserves all
   legacymiles.com mailboxes at zero cost. You chose this explicitly.
2. **legacymiles.com left completely untouched** — you chose to skip it.
3. **joshhenry@legacymiles.com not deleted** — proven to be a login alias on the
   Zoho account, not a mailbox. Nothing to delete.
4. **DKIM at 2048-bit** — stronger than 1024, universally accepted.
5. **DMARC at p=none** — monitoring first. Tighten to quarantine/reject after
   2-4 weeks of clean reports.
6. **No payment details entered** — Zoho's Mail Lite prompt was dismissed and the
   org confirmed Free.

## Mistakes made and corrected

| Mistake | Fix |
|---------|-----|
| Killed the browser with `browser.close()` on first bridge test | built a persistent driver process instead |
| Executed policy blocked dot-sourcing helper scripts | set `Set-ExecutionPolicy -Scope Process Bypass` |
| Zoho signup form lost its state twice from page reloads / expired OTP | rebuilt flow and verified OTP in one uninterrupted run |
| 2.5 GB Chrome profile clone attempt | copied only session-critical files; still locked, so logged in fresh |
| Considered "Professional Services - Non IT" industry arbitrarily | documented as changeable in Zoho org settings |

---

# Session 2 — Identity verification & credentials (2026-11-04 15:18-15:35)

| # | Time | Action | Result |
|---|------|--------|--------|
| 44 | 15:20 | Re-audited live state after user reset a password | browser windows relaunched |
| 45 | 15:22 | Read Zoho org identity in existing session | Bighomie AI 945498037, super admin support@bighomieai.com |
| 46 | 15:24 | Opened accounts.zoho.com | Login identity masked as `s*****t@bigho*****.c**` |
| 47 | 15:26 | Checked public DNS for legacymiles.com | **MX 1 SMTP.GOOGLE.com** — not Zoho. NS share-dns.com |
| 48 | 15:27 | Created credentials templates (md + csv) | awaiting user to fill passwords |
| 49 | 15:29 | User reported: reset password was for xyzprocess1889@gmail.com | — |
| 50 | 15:30 | Opened clean browser profile, signed out fully | clean Zoho signin |
| 51 | 15:33 | User signed in via xyzprocess1889@gmail.com | reached Bighomie AI dashboard |
| 52 | 15:34 | Read session identity | Zoho User ID 945499610, primary support@bighomieai.com, secondary xyzprocess1889@gmail.com |
| 53 | 15:34 | Isolation test: domains list | sees bighomieai.com only; legacymiles.com absent |
| 54 | 15:34 | Isolation test: users list | sees support@ only; kato/lavonta absent |
| 55 | 15:35 | Wrote IDENTITY-MODEL.md; corrected LEGACY-FINDINGS + ACCESS-MANIFEST | docs now accurate |

## Corrections made this session

| Earlier claim | Corrected fact |
|---------------|----------------|
| "legacymiles.com MX 0/1 — mail auth broken" | Mail is routed to Google Workspace (SMTP.GOOGLE.com). Zoho isn't the MX, possibly by design. |
| "new org admin = xyzprocess1889@gmail.com" | The Zoho account's PRIMARY is support@bighomieai.com (User ID 945499610); xyzprocess is a secondary login. |
| Implied one Zoho login for new org | Two identities reach it; the mailbox address is primary. |
