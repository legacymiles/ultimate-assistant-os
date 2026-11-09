# Zoho Mail DNS Records — bighomieai.com

Target zone: **bighomieai.com** (Cloudflare, zone ID `9fdd8c5a70f9518ecbed9e7c056d7acf`)
Prepared: 2026-11-04  ·  Timezone: America/Indianapolis

## 1. MX — Mail delivery (REQUIRED)

| Type | Name | Content (Mail Server) | Priority | TTL | Proxy |
|------|------|-----------------------|----------|-----|-------|
| MX | `@` (bighomieai.com) | `mx.zoho.com` | 10 | Auto | DNS only |
| MX | `@` (bighomieai.com) | `mx2.zoho.com` | 20 | Auto | DNS only |
| MX | `@` (bighomieai.com) | `mx3.zoho.com` | 50 | Auto | DNS only |

Cloudflare UI: **DNS → Records → Add record → Type: MX**
- "Mail Server" field = content above
- "Priority" = the number above
- Proxy status does **not** apply to MX (grey cloud / DNS only automatically)

⚠️ There must be **no other MX records** on `@` (no Cloudflare Email Routing MX, no Google Workspace MX).

## 2. SPF — Authorized senders (REQUIRED)

| Type | Name | Content | TTL |
|------|------|---------|-----|
| TXT | `@` (bighomieai.com) | `v=spf1 include:zoho.com ~all` | Auto |

Rules:
- Exactly **one** SPF record per name. Two TXT records both starting `v=spf1` = SPF breaks (permerror).
- If you later send through another service, merge into the same string, never add a second record.

## 3. DKIM — Message signing (REQUIRED)

Zoho provides the **selector** and the **public key value** in the admin console at
`Mail Admin → Domains → bighomieai.com → Email Authentication → DKIM → Add`.

| Type | Name | Content |
|------|------|---------|
| TXT | `zmail._domainkey` | *(Zoho generates — paste exactly)* |

- Selector is normally `zmail` → full name becomes `zmail._domainkey.bighomieai.com`.
- Zoho displays a 2048-bit key in `v=DKIM1; k=rsa; p=...` form. Paste **entire** value on one line.
- Cloudflare may split long TXT values — that is fine and expected.
- Verify with: `dig +short TXT zmail._domainkey.bighomieai.com`

## 4. DMARC — Policy & reporting (STRONGLY RECOMMENDED)

| Type | Name | Content |
|------|------|---------|
| TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:support@bighomieai.com; pct=100; adkim=r; aspf=r` |

Start at `p=none` (monitor only). After 2–4 weeks of clean reports, tighten to
`p=quarantine` then `p=reject`. Do not start at reject — you will silently lose legitimate mail.

## 5. Domain ownership verification (if Zoho asks)

Zoho sometimes requests a TXT proof record in addition to MX:

| Type | Name | Content |
|------|------|---------|
| TXT | `@` | `zoho-verification=zb<ORGID>.zmverify.zoho.com` |

The exact string is shown by Zoho in the domain-verification step — **copy theirs, do not invent it**.

## 6. Optional but useful

| Type | Name | Content | Purpose |
|------|------|---------|---------|
| CNAME | `mail` | `mail.zoho.com` | Webmail shortcut at mail.bighomieai.com |
| TXT | `@` | `v=M1;` style MTA-STS (advanced) | Strict TLS to Zoho — do this later |

## Propagation

- Cloudflare pushes changes to its edge in **seconds**.
- Public resolvers (1.1.1.1, 8.8.8.8) usually see it in **1–5 minutes**.
- Zoho's own checker can lag **up to 60 minutes**. Do not panic-delete records; wait it out.

## Order of operations (important)

1. Add domain in Zoho → get DKIM key
2. Add MX + SPF to Cloudflare
3. Verify MX in Zoho
4. Add DKIM TXT → verify
5. Add DMARC
6. Create `support@bighomieai.com` mailbox
7. Send/receive test both directions
