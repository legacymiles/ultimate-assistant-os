# Identity Model — Who Logs In Where (VERIFIED 2026-11-04)

## The short answer

**You have two completely separate Zoho accounts. They do not interfere.**

| | Account A (new) | Account B (legacy) |
|---|---|---|
| **Zoho User ID** | `945499610` | `800584659` |
| **Primary login email** | `support@bighomieai.com` | `henrybanks305@gmail.com` |
| **Secondary login email** | `xyzprocess1889@gmail.com` | `joshhenry@legacymiles.com` (alias) |
| **Organization** | Bighomie AI (`945498037`) | The Henry Legacy (`800582222`) |
| **Domain** | `bighomieai.com` | `legacymiles.com` |
| **Users** | 1 (support@bighomieai.com) | 4 (joshua, kato, lavonta, support@legacymiles.com) |
| **Mail handled by** | Zoho (MX → zoho.com) | **Google Workspace** (MX → SMTP.GOOGLE.com) |
| **DNS hosted at** | Cloudflare | share-dns.com |

## The nuance you should know

Both of these can sign you into Account A:
- `support@bighomieai.com` ← **this is the primary**
- `xyzprocess1889@gmail.com` ← added as a secondary address

So when you "reset the password for xyzprocess1889@gmail.com", you were resetting a
**Gmail (Google) password**, OR adding/resetting a login method on the Zoho
account. Either way, `support@bighomieai.com` is the key that actually owns the org.

Zoho shows `Super Administrator Email Address: support@bighomieai.com` in the
console because that mailbox is the org's super admin — even though the org was
*created* using the Gmail address.

## Proof of separation (tested, not assumed)

Signed into Account A, then checked:

| Test | Result |
|------|--------|
| Domains list shows | `bighomieai.com` only |
| sees `legacymiles.com`? | **NO** |
| Users list shows | `support@bighomieai.com` only |
| sees `kato@legacymiles.com`? | **NO** |
| sees `lavonta@legacymiles.com`? | **NO** |

That is exactly the isolation you asked for. Account A cannot see, edit, or
damage Account B in any way.

## The one thing that was NOT as assumed

I earlier reported legacymiles.com's Zoho org had "MX 0/1 — not configured" and
called its mail auth broken. **That was misleading.**

`legacymiles.com`'s actual public MX is:

```
legacymiles.com  MX 1  SMTP.GOOGLE.com
```

Its mail is handled by **Google Workspace**, not Zoho. The Zoho org exists and
holds the mailboxes, but the domain's inbound mail is routed to Google.
So "0/1 Domains with MX" in Zoho just means Zoho is not the MX — which may be
entirely intentional.

Also worth noting: its SPF record is `v=spf1 include:_://google.com ~all`,
which looks **malformed** (should be `_spf.google.com`). That would explain mail
 landing in spam if Google Workspace is sending. Worth fixing, but it is
 Account B's business, untouched.

## Rules to avoid interference

1. **Never** add `bighomieai.com` to Account B — it is already in Account A, and
   Mail Free allows only one domain per org.
2. **Never** add `legacymiles.com` to Account A — same reason.
3. Sign into the right account by checking the org name in the top-left after login.
4. Zoho allows only ONE active login per browser session. If you see the wrong
   org, sign out fully (not just close the tab) and sign back in.
5. Both accounts are on Mail Free = 5 users each. No billing risk.

## How to sign in cleanly to each

**Bighomie AI (new):**
1. Go to https://mailadmin.zoho.com
2. If already logged in, click your avatar → Sign Out
3. Sign in with `support@bighomieai.com` (or `xyzprocess1889@gmail.com`)
4. Verify top-left says **Bighomie AI**

**The Henry Legacy (legacy):**
1. Same URL
2. Sign out completely first
3. Sign in with `henrybanks305@gmail.com`
4. Verify top-left says **The Henry Legacy**

Using two different browsers (or one normal + one private window) is the easiest
way to stay signed into both at once.
