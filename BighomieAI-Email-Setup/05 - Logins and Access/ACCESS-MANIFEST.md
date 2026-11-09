# Logins & Access — Verified Identity Model

> ⚠️ **Local only. Do not upload, commit, or sync.**
> Passwords live in `DO NOT COMMIT\CREDENTIALS-FILL-IN.md` — fill that in yourself.

---

## VERIFIED 2026-11-04: two separate Zoho accounts, zero interference

| | **Account A — NEW** | **Account B — LEGACY** |
|---|---|---|
| Zoho User ID | `945499610` | `800584659` |
| Primary login | `support@bighomieai.com` | `henrybanks305@gmail.com` |
| Secondary login | `xyzprocess1889@gmail.com` | `joshhenry@legacymiles.com` |
| Organization | Bighomie AI `945498037` | The Henry Legacy `800582222` |
| Domain | `bighomieai.com` | `legacymiles.com` |
| Plan | Mail Free | Mail Free |
| Users | 1 | 4 |
| Mail routed by | Zoho | **Google Workspace** |
| DNS hosted at | Cloudflare | share-dns.com |

**Tested isolation:** signed into Account A, the Domains list showed only
`bighomieai.com`; `legacymiles.com` invisible; users kato/lavonta invisible.
Account A cannot see or touch Account B. ✅

---

## 1. Cloudflare — registrar + DNS for bighomieai.com
| Field | Value |
|-------|-------|
| URL | https://dash.cloudflare.com |
| Login | `Jackstaxx25@gmail.com` (Continue with Google) |
| Account ID | `f494ff1c8fbf76ee945237a9009398fc` |
| Zone ID | `9fdd8c5a70f9518ecbed9e7c056d7acf` |
| Password | **yours — see CREDENTIALS-FILL-IN.md** |

## 2. Zoho Mail — NEW org "Bighomie AI"
| Field | Value |
|-------|-------|
| Admin URL | https://mailadmin.zoho.com |
| Webmail | https://mail.zoho.com |
| Org ID / name | `945498037` / Bighomie AI |
| Primary login | `support@bighomieai.com` (Zoho User ID `945499610`) |
| Secondary login | `xyzprocess1889@gmail.com` (same org) |
| Password | **see CREDENTIALS-FILL-IN.md** |

Both logins reach **only** this org. Neither shows legacymiles.com.

## 3. The mailbox
| Field | Value |
|-------|-------|
| Address | `support@bighomieai.com` |
| Webmail | https://mail.zoho.com |
| Display name | joshua henry |
| IMAP | `imap.zoho.com:993` SSL |
| SMTP | `smtp.zoho.com:465` SSL / `587` STARTTLS |
| App password | create in Zoho Accounts → Security → App Passwords if using 2FA |

## 4. Zoho Mail — LEGACY org "The Henry Legacy" (UNTOUCHED)
| Field | Value |
|-------|-------|
| Org ID / name | `800582222` / The Henry Legacy |
| Admin login | `henrybanks305@gmail.com` (Zoho User ID `800584659`) |
| Secondary | `joshhenry@legacymiles.com` — **login alias, not a mailbox** |
| Domain | `legacymiles.com` |
| Mail routed by | **Google Workspace** (`MX 1 SMTP.GOOGLE.com`), not Zoho |
| Password | **yours — see CREDENTIALS-FILL-IN.md** |

## 5. Gmail accounts (Google — separate passwords from Zoho)
| Address | Role |
|---------|------|
| `xyzprocess1889@gmail.com` | signup identity for new org, secondary login to Account A |
| `henrybanks305@gmail.com` | legacy org admin identity |
| `jackstaxx25@gmail.com` | Cloudflare SSO + external test target |

---

## How to stay out of each other's way

1. After any Zoho login, **check the org name top-left** — Bighomie AI vs The Henry Legacy.
2. To switch orgs you must **sign out fully**, not just navigate away.
3. Use two browsers (or normal + incognito) to hold both sessions at once.
4. Never add `bighomieai.com` to Account B or `legacymiles.com` to Account A —
   Mail Free is one domain per org.

## Recovery paths
- Cloudflare → `Jackstaxx25@gmail.com`
- New Zoho org → `support@bighomieai.com` or `xyzprocess1889@gmail.com`
- Legacy Zoho org → `henrybanks305@gmail.com`
- Domain loss = total loss. Guard Cloudflare access first.
