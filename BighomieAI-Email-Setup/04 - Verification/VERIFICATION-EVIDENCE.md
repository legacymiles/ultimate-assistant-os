# Verification Evidence — bighomieai.com

All tests run 2026-11-04 (America/Indianapolis).

---

## 1. DNS propagation — public resolvers

Queried 1.1.1.1 (Cloudflare) and 8.8.8.8 (Google) independently.

### MX
```
bighomieai.com MX 10 mx.zoho.com
bighomieai.com MX 20 mx2.zoho.com
bighomieai.com MX 50 mx3.zoho.com
```
✅ Resolves identically on both resolvers.

### SPF
```
bighomieai.com TXT "v=spf1 include:zoho.com ~all"
```
✅ Live.

### DKIM
```
zmail._domainkey.bighomieai.com TXT "v=DKIM1; k=rsa; p=MIIBIjANBgkqh..."
```
✅ Live on both 1.1.1.1 and 8.8.8.8.

### DMARC
```
_dmarc.bighomieai.com TXT "v=DMARC1; p=none; rua=mailto:support@bighomieai.com; pct=100; adkim=r; aspf=r"
```
✅ Live on both resolvers.

---

## 2. Zoho's own verifiers (authoritative pass/fail)

| Check | Zoho message | Result |
|-------|--------------|--------|
| Ownership | Domain Ownership Verified, Verified By support@bighomieai.com, 11/4/26 | ✅ |
| MX | "Your domain's MX Records are pointed to Zoho" — 10 mx.zoho.com / 20 mx2.zoho.com / 50 mx3.zoho.com | ✅ |
| SPF | "Your domain's SPF Records have been pointed successfully" — v=spf1 include:zoho.com ~all | ✅ |
| DKIM | "DKIM selector is successfully verified" | ✅ |
| Domain status | **Completed** | ✅ |
| Dashboard counters | Domains with MX 1/1 · SPF 1/1 · DKIM 1/1 | ✅ |

---

## 3. OUTBOUND test — support@ → Gmail

Sent from Zoho webmail: `support@bighomieai.com` → `jackstaxx25@gmail.com`
Subject: "BighomieAI email test - setup verification"
Time: 1:30 PM · Zoho Sent folder: 1 KB · Outbox: empty

**Gmail received it in the INBOX (not spam).**

### Raw headers pulled from Gmail "Show original"

```
Authentication-Results: mx.google.com;
  dkim=pass header.i=@bighomieai.com header.s=zmail header.b=uF3nJDny;
  spf=pass (google.com: domain of support@bighomieai.com designates
    165.173.180.55 as permitted sender) smtp.mailfrom=support@bighomieai.com;
  dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=bighomieai.com

Received-SPF: pass (google.com: domain of support@bighomieai.com designates
  165.173.180.55 as permitted sender) client-ip=165.173.180.55;

From: joshua henry <support@bighomieai.com>
Return-Path: <support@bighomieai.com>
DKIM-Signature: a=rsa-sha256; s=zmail; d=bighomieai.com; v=1; c=relaxed/relaxed;
X-Mailer: Zoho Mail
```

**Verdict: SPF ✅ · DKIM ✅ · DMARC ✅ · inbox placement ✅**

That is a perfect authentication result. Gmail explicitly validated the
`zmail` selector and confirmed domain alignment.

---

## 4. INBOUND test — Gmail → support@

Sent from `jackstaxx25@gmail.com` → `support@bighomieai.com`
Subject: "INBOUND-DELIVERY-TEST-ZOHO"
Arrived in Zoho inbox at **1:42 PM**, 1 KB.

### Second inbound test — self-send
`support@bighomieai.com` → `support@bighomieai.com`
Subject: "SELF-SEND INBOUND TEST SELF9a2508"
Arrived at **1:45 PM**.

Zoho inbox after tests showed **4 messages**: 2× welcome@zoho.com + 2 test
messages. Inbox count incremented 2 → 4 exactly as expected.

**Verdict: inbound mail delivery ✅**

---

## 5. MX reachability from outside

```
mx.zoho.com  → 136.143.191.44
mx2.zoho.com → 136.143.191.44
mx3.zoho.com → 136.143.191.44

Test-NetConnection mx.zoho.com:25 → True
Test-NetConnection mx2.zoho.com:25 → True
```

Port 25 to Zoho is open and speaking SMTP. A raw SMTP probe from this machine
was accepted at the protocol level but rejected with
`5.7.1 Mail rejected due to antispam policy` — expected, because a residential
IP with no SPF/PTR reputation cannot inject mail into Zoho. That rejection
proves the MX is live and enforcing policy, not that anything is broken.

---

## Summary table

| Capability | Status |
|------------|--------|
| MX records resolve publicly | ✅ |
| Zoho accepts MX as authoritative | ✅ |
| SPF present + passing | ✅ |
| DKIM selector present + verified | ✅ |
| DMARC present | ✅ |
| Send to external (Gmail) | ✅ inbox |
| Receive from external (Gmail) | ✅ |
| Receive from self | ✅ |
| Inbox in Gmail spam? | No — inbox |
| Website | none (no A record yet) |
