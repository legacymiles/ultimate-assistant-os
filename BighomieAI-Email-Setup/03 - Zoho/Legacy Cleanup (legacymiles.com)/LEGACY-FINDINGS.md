# legacymiles.com — Legacy Org Findings (UNCHANGED)

## Verdict
Nothing was changed by me. Documented only. **Account B is fully separate from
Account A (bighomieai.com)** — proven by isolation testing.

## Identity
| Field | Value |
|-------|-------|
| Zoho User ID | `800584659` |
| Primary login | `henrybanks305@gmail.com` |
| Secondary login | `joshhenry@legacymiles.com` |
| Org ID | `800582222` |
| Org name | The Henry Legacy |
| Plan | Mail Free |

## Users
| User | Address | Last sign-in |
|------|---------|--------------|
| joshua | henrybanks305@gmail.com (admin) | today |
| Kato | kato@legacymiles.com | 10 months ago |
| Lavonta | lavonta@legacymiles.com | 10 months ago |
| Support | support@legacymiles.com | never |

## The joshhenry question — resolved
`joshhenry@legacymiles.com` is **not a mailbox**. It is a secondary email on the
Zoho account, added ~3 years ago, usable for sign-in and password reset.
Nothing to delete; no mail lost.

To remove it: Zoho Accounts → My Email Addresses → remove.

## CORRECTION: mail is handled by Google, not Zoho

An earlier note in this folder said legacymiles.com's mail auth was "broken"
because Zoho showed "MX 0/1". **That conclusion was wrong.**

Actual public DNS:
```
legacymiles.com  MX 1  SMTP.GOOGLE.com
legacymiles.com  NS     a.share-dns.com, b.share-dns.net
```

Mail for legacymiles.com goes to **Google Workspace**. Zoho hosts the org and its
user records, but is not the MX. "0/1 Domains with MX" in Zoho simply means Zoho
isn't the mail exchanger — which may be deliberate.

## Real issue worth fixing (Account B's business)
SPF currently reads:
```
v=spf1 include:_://google.com ~all
```
That is **malformed** — `_://google.com` is not valid. Google Workspace normally
requires `include:_spf.google.com`. A broken SPF means Google-sent mail from
legacymiles.com is more likely to land in spam.

Suggested correction (only after confirming with whoever administers that DNS):
```
v=spf1 include:_spf.google.com ~all
```

## Zoho's "Yet to reverify your ownership"
Zoho wants the ownership TXT re-checked for legacymiles.com. As long as Google is
the MX, this mostly affects Zoho-side features, not delivery. It predates this
work and was left alone.

## What I did NOT do
- Did not delete legacymiles.com
- Did not delete or alter any user
- Did not change its DNS
- Did not add bighomieai.com to it
