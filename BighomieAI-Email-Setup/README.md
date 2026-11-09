# BighomieAI Email Setup — Master Folder

> **NOT the canonical copy anymore.**
> The live, linked record now lives in the Jarvis Vault:
> `C:\Users\honey\Jarvis Vault` → topics/**, people/**, notes/**, decisions/**.
> This folder is the **raw build archive**: screenshots, DNS dumps, the
> fill-in credential sheet, and the action log. Keep it, but edit the vault.

**Domain:** bighomieai.com
**Mailbox:** support@bighomieai.com
**Status:** ✅ **WORKING — inbound and outbound verified**
**Completed:** 2026-11-04 (America/Indianapolis)

---

## TL;DR

Your domain is on Cloudflare. Your mailbox is on Zoho. They are connected and
proven working end to end:

- Mail **sent from** `support@bighomieai.com` lands in Gmail's **inbox** with
  `spf=pass`, `dkim=pass`, `dmarc=pass`.
- Mail **sent to** `support@bighomieai.com` arrives in Zoho.

Nothing is half-finished. Nothing is waiting on you.

---

## What was built

```
Cloudflare (registrar + DNS)          Zoho Mail (mailbox)
bighomieai.com                         Org: Bighomie AI (945498037)
  MX  10 mx.zoho.com                   Plan: Mail Free
  MX  20 mx2.zoho.com       ──────►    support@bighomieai.com
  MX  50 mx3.zoho.com
  TXT v=spf1 include:zoho.com ~all
  TXT zmail._domainkey (2048-bit RSA)
  TXT _dmarc (p=none, reports to support@)
```

---

## Read in this order

| # | Folder / File | What's inside |
|---|---------------|---------------|
| 1 | `01 - Current State\BEFORE-STATE.md` | What existed before any change |
| 2 | `02 - Cloudflare\How-Email-Routing-Works.md` | The architecture, plainly explained |
| 3 | `02 - Cloudflare\DNS Records (Copy-Paste)\Zoho-DNS-Records.md` | Reference matrix |
| 4 | `02 - Cloudflare\DNS Records (Copy-Paste)\APPLIED-RECORDS.md` | **Exactly what is live now** |
| 5 | `03 - Zoho\Mailbox Setup\ORG-AND-MAILBOX-FACTS.md` | Org IDs, plan, domain state |
| 6 | `03 - Zoho\Legacy Cleanup (legacymiles.com)\LEGACY-FINDINGS.md` | The joshhenry discovery |
| 7 | `04 - Verification\VERIFICATION-EVIDENCE.md` | **Proof it works** — headers, tests |
| 8 | `05 - Logins and Access\ACCESS-MANIFEST.md` | Which login does what (**local only**) |
| 9 | `06 - Log and Timeline\CHANGELOG.md` | Every action, timestamped |
| 10 | `07 - Jarvis Notes\JARVIS-HANDOFF.md` | Agent handoff context |

---

## Key identifiers

| Thing | Value |
|-------|-------|
| Domain | `bighomieai.com` |
| Cloudflare zone ID | `9fdd8c5a70f9518ecbed9e7c056d7acf` |
| Cloudflare account ID | `f494ff1c8fbf76ee945237a9009398fc` |
| Cloudflare login | `Jackstaxx25@gmail.com` |
| Nameservers | `bailey.ns.cloudflare.com`, `yoxall.ns.cloudflare.com` |
| Zoho org (new) | **Bighomie AI**, ID `945498037` |
| Zoho primary login | `support@bighomieai.com` (User ID `945499610`) |
| Zoho secondary login | `xyzprocess1889@gmail.com` |
| Zoho org (old) | The Henry Legacy, ID `800582222` — **untouched** |
| Legacy login | `henrybanks305@gmail.com` (User ID `800584659`) |
| Mailbox | `support@bighomieai.com` |
| DKIM selector | `zmail` (2048-bit) |
| Verification code | `zb94090621` |

---

## Checklist — all done

- [x] Cloudflare zone confirmed active
- [x] Current DNS captured (it was empty)
- [x] Zoho Free one-domain limit identified
- [x] Second Zoho org created for bighomieai.com (no payment)
- [x] bighomieai.com added + ownership verified
- [x] MX ×3 added in Cloudflare + verified by Zoho
- [x] SPF added + verified
- [x] DKIM 2048-bit added + verified
- [x] DMARC added (p=none)
- [x] support@bighomieai.com mailbox created
- [x] Outbound test → Gmail inbox, all auth pass
- [x] Inbound test → Zoho inbox
- [x] Phone/desktop IMAP settings documented

---

## The three things you should know

### 1. You have TWO fully separate Zoho accounts
**Account A (new):** primary `support@bighomieai.com`, secondary `xyzprocess1889@gmail.com`
→ org Bighomie AI (945498037) → bighomieai.com only.

**Account B (legacy):** primary `henrybanks305@gmail.com`, secondary `joshhenry@legacymiles.com`
→ org The Henry Legacy (800582222) → legacymiles.com only.

**Tested:** signed into Account A, legacymiles.com and its users were completely
invisible. They cannot interfere. ✅

Rule: after login, check the org name in the top-left. To switch, sign out fully.

### 2. joshhenry@legacymiles.com was never a mailbox
It is a secondary *login alias* on your Zoho account. Nothing to delete and
nothing was lost. Details in `03 - Zoho\Legacy Cleanup`.

### 3. Your DMARC is watching, not enforcing
`p=none` means "report only, don't block". After 2-4 weeks of clean reports,
tighten to `p=quarantine` then `p=reject`. Do not jump straight to reject or you
will silently lose real mail.

---

## Where the passwords are

`05 - Logins and Access\DO NOT COMMIT\CREDENTIALS-FILL-IN.md`

That file has every login labeled (Cloudflare, both Zoho accounts, all three
Gmail addresses, the mailbox, IMAP/SMTP) with blank fields for you to fill in.
A `.csv` version is there too if you prefer a spreadsheet.

Passwords are deliberately **not** pre-filled — you type them in once, so they
never pass through a chat log.

## Honest caveats

1. **No website.** `bighomieai.com` has no A/AAAA record. It is mail-only right
   now. Adding a site later will not disturb mail.
2. **Screenshots are point-in-time.** They show the flow as it happened.
3. **Passwords are not in this folder** except the one generated during signup.
   Your existing Cloudflare/Zoho/Gmail passwords were never entered into this
   session.
4. **legacymiles.com still has problems** — its MX and SPF are unconfigured and
   Zoho wants ownership re-verified. That predates this work and was left alone
   as you asked.
5. **Sending reputation starts at zero.** A brand-new domain sending cold email
   at volume will be throttled by Gmail regardless of perfect DNS. Warm up slowly.


