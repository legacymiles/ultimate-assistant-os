# How It All Connects — bighomieai.com Email Architecture

Written 2026-11-04 · America/Indianapolis

## The four moving parts

```
   YOU / USERS
        │  read+send mail
        ▼
┌──────────────────┐        ┌───────────────────────┐
│  ZOHO MAIL       │◄──────►│  CLOUDFLARE DNS       │
│  (the mailbox)   │  MX,   │  (the signpost)       │
│  support@        │  SPF,  │  zone: bighomieai.com │
│  bighomieai.com  │  DKIM, │  NS: bailey/yoxall    │
└──────────────────┘  DMARC └───────────────────────┘
        ▲                            │
        │   deliver mail             │  nameserver delegation
        │                            ▼
┌──────────────────┐        ┌───────────────────────┐
│ SENDER (anyone)  │        │ REGISTRY (.com)       │
│ gmail, outlook…  │        │ via Cloudflare Registrar│
└──────────────────┘        └───────────────────────┘
```

## What each piece actually does

**Cloudflare** — you bought the domain here, so Cloudflare is both the
**registrar** (who owns the name at the .com registry) and the **DNS host**
(who answers "where does mail for this domain go?").

Because you use Cloudflare's nameservers — `bailey.ns.cloudflare.com` and
`yoxall.ns.cloudflare.com` — Cloudflare is the single source of truth for every
record. Nothing else needs to be configured anywhere.

**Zoho Mail** — stores the actual mailbox, provides the webmail at
mail.zoho.com, and provides IMAP/SMTP for phone and desktop clients.
Zoho does **not** own the domain; it only reads the DNS records Cloudflare
publishes to prove it is allowed to handle this domain's mail.

**The chain of trust:**
1. `.com` registry → points to Cloudflare nameservers
2. Cloudflare MX record → says "mail for bighomieai.com goes to Zoho"
3. Zoho → accepts the mail, and its SPF + DKIM signatures prove to recipients
   that outgoing mail really came from your domain (not a spammer forging it)

**Break any link and mail fails:**
- No MX → nobody can send *to* you
- No SPF/DKIM → your mail lands in spam or is rejected
- No DMARC → you have no policy or visibility when someone forges your domain

## Why DKIM matters most

SPF alone is weak: it breaks whenever mail is forwarded, and it only checks
the envelope sender. DKIM signs the message itself, so it survives forwarding.
Gmail/Yahoo/Microsoft now effectively require SPF **and** DKIM for bulk senders,
and increasingly for all senders. Treat DKIM as mandatory, not optional.

## Why the Zoho org structure matters

Zoho Mail **Free** permits exactly **one custom domain per organization**.
`legacymiles.com` already occupies that slot inside the org *The Henry Legacy*
(org ID 800582222, created 2023-01-14, admin `henrybanks305@gmail.com`).

That is why `bighomieai.com` could not be added there. The chosen resolution is a
**separate, independent Zoho organization** dedicated to `bighomieai.com`, so that:

- legacymiles.com keeps working exactly as-is
- no existing mailbox is deleted
- the new domain gets its own free slot

**Trade-off to remember:** two orgs = two logins. The bighomieai.com org is
administered separately from The Henry Legacy. Both are free.

## Record ownership summary

| Record | Lives in | Points to | Purpose |
|--------|----------|-----------|---------|
| NS | .com registry | Cloudflare | delegation |
| MX ×3 | Cloudflare | mx/mx2/mx3.zoho.com | inbound mail |
| TXT SPF | Cloudflare | include:zoho.com | outbound authorization |
| TXT DKIM | Cloudflare | Zoho key (`zmail._domainkey`) | outbound signing |
| TXT DMARC | Cloudflare | your policy | forgery policy/reporting |
| A/CNAME | Cloudflare | your website host | website only, unrelated to mail |

## Common failure modes and what they look like

| Symptom | Cause | Fix |
|---------|-------|-----|
| Mail to you bounces "no MX" | MX missing or proxied | add 3 MX, DNS-only |
| Your mail goes to spam | SPF missing / two SPF records | one TXT `v=spf1 include:zoho.com ~all` |
| Gmail shows "via" warning | DKIM not verified | add `zmail._domainkey` TXT |
| Zoho says "domain not verified" | verification TXT missing or stale cache | wait up to 60 min, re-check |
| Everything worked, then broke | two SPF/DMARC records | delete duplicates, keep one |
