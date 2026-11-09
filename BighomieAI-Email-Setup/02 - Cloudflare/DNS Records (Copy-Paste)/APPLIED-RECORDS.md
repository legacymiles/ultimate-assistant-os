# DNS Records Actually Applied

Applied 2026-11-04 via Cloudflare dashboard API (same-origin, authenticated session).
Zone: `bighomieai.com` · Zone ID `9fdd8c5a70f9518ecbed9e7c056d7acf`

## Final record set (7 records)

| # | Type | Name | Content | Priority | Proxied | Purpose |
|---|------|------|---------|----------|---------|---------|
| 1 | MX | `@` | `mx.zoho.com` | 10 | n/a | Inbound mail — primary |
| 2 | MX | `@` | `mx2.zoho.com` | 20 | n/a | Inbound mail — secondary |
| 3 | MX | `@` | `mx3.zoho.com` | 50 | n/a | Inbound mail — tertiary |
| 4 | TXT | `@` | `v=spf1 include:zoho.com ~all` | — | no | Outbound sender authorization |
| 5 | TXT | `@` | `zoho-verification=zb94090621.zmverify.zoho.com` | — | no | Domain ownership proof |
| 6 | TXT | `zmail._domainkey` | `v=DKIM1; k=rsa; p=MIIBIjANBgkq...` (410 chars) | — | no | DKIM message signing |
| 7 | TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:support@bighomieai.com; pct=100; adkim=r; aspf=r` | — | no | DMARC policy + reporting |

## Record IDs (for future edits/deletes)

Query with:
```
GET /api/v4/zones/9fdd8c5a70f9518ecbed9e7c056d7acf/dns_records
```

## DKIM public key (full)

```
v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA5k5H2lcS/wXlxLmMyo7U43obl5E7O3XzcmEArEAZ4M5SMR4o5F7E6VdQS08ubIECqd4QhtKYTmUIeZ1gjY6bOV13uP2vnPclPG9JlhPaeP5mLcZEClccIFGF7xBGZIZmsOkxOF4fZfXQLlKgCXVlbAbZpcdPDrj2HYvyAFj0uLgLMfheeQMbE/qDUxy4b4L/muWBBxJjbH14WUXD28W4+9q7picTq4Hnje6ZELu9OUui+pnugRXlx3NHDF05T95q6jx+wKOUaeyPTmADM+cKu0LRTl4LZuxjZIdofEi4zS+uM8BXL4Qxx7J6zBk8YwpjydRS7eO/7cjyOocUMjCEywIDAQAB
```

Selector: `zmail` · Key length: 2048-bit · Algorithm: RSA-SHA256

## Deliberately NOT added

| Record | Why |
|--------|-----|
| Cloudflare Email Routing MX | Would conflict with Zoho MX. Must stay off. |
| Google Workspace MX | Same conflict. |
| A / AAAA / CNAME at `@` | This domain has no website yet. Add later if you build one. |
| `mail` CNAME → `mail.zoho.com` | Optional convenience for mail.bighomieai.com. Not added. |

## If you ever need to delete and redo

1. Delete MX records 1-3 first, or mail routing breaks silently.
2. SPF: ensure only ONE `v=spf1` TXT exists at `@`.
3. DKIM: deleting `zmail._domainkey` invalidates all signatures immediately.
4. DMARC: safe to change any time; `p=none` is monitoring-only.
