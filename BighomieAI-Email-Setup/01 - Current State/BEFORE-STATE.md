# Before / After State

## Cloudflare zone bighomieai.com — BEFORE (2026-11-04 11:47)

| Item | Value |
|------|-------|
| Zone ID | `9fdd8c5a70f9518ecbed9e7c056d7acf` |
| Status | Active |
| Plan | Free Website |
| Nameservers | `bailey.ns.cloudflare.com`, `yoxall.ns.cloudflare.com` |
| DNS records | **0 — completely empty** |
| MX | none |
| SPF | none |
| DKIM | none |
| DMARC | none |

The zone was freshly registered with nothing configured. No A record,
no www, no mail records.

## Zoho — BEFORE

### Org 1: The Henry Legacy (UNTOUCHED)
| Item | Value |
|------|-------|
| Org ID | `800582222` |
| Created | 2023-01-14 |
| Plan | Mail Free |
| Domain | `legacymiles.com` (1 domain — at the Free plan limit) |
| Admin | `henrybanks305@gmail.com` |
| Users | 4 (joshua, kato, lavonta, support@legacymiles.com) |
| Domain status | "Yet to reverify your ownership" (pre-existing warning) |
| MX | 0/1 configured |
| SPF | 0/1 configured |
| DKIM | 1/1 configured |

**Note:** `joshhenry@legacymiles.com` does **not** exist as a mailbox.
It is a *secondary email address* on the Zoho account, registered 3 years ago.
That is why it was not found on the Users page.

### Org 2: bighomieai.com (NEW, created today)
| Item | Value |
|------|-------|
| Name | Bighomie AI |
| Admin | `xyzprocess1889@gmail.com` |
| Plan | Mail Free (5 licenses) |
| Domain | `bighomieai.com` |
| Mailbox | `support@bighomieai.com` |

## Why a second org was necessary

Zoho Mail Free permits **exactly one custom domain per organization**.
Attempting to add `bighomieai.com` to The Henry Legacy produced:

> "You have reached the maximum number of domains allowed.
> Please upgrade to a paid plan to add more domains."

A second free org was the only option that preserved every existing
legacymiles.com mailbox at zero cost.
