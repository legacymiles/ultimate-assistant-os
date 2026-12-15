// The service worker. Three jobs now, where it used to have one.
//
//   1. On install, adopt the hub and token the download was built with.
//   2. Keep the list of sites the owner switched watching on for, as real
//      registered content scripts — one per site, never a pattern.
//   3. Take what the watcher saw, work out what it means, and put it in the
//      owner's capture inbox for them to confirm.
//
// It still has no alarms, no tab listeners and no navigation hooks: it learns
// that a page exists only because a script the owner asked for spoke to it.
// Watching one site does not let it see another, and the list is the owner's —
// kept in this browser, switched on and off from the popup, and shown back to
// them in Jarvis on every capture the watcher sends.

importScripts("config.js");

/** Registration ids are derived from the host, so they can be undone by host. */
const idFor = (host) => `watch:${host}`;

async function watchedHosts() {
  const { watched } = await chrome.storage.local.get("watched");
  return Array.isArray(watched) ? watched : [];
}

/**
 * Register the watcher for one host.
 *
 * `content.js` is loaded with it and first: the watcher reads fields through
 * that file's readers rather than keeping a second copy of them. Both are
 * `document_idle`, because a form that has not rendered has no fields to find.
 */
async function register(host) {
  const id = idFor(host);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] }).catch(() => []);
  if (existing.length) return;
  await chrome.scripting.registerContentScripts([
    {
      id,
      matches: [`https://${host}/*`],
      js: ["content.js", "watch.js"],
      runAt: "document_idle",
      allFrames: false,
      persistAcrossSessions: true,
    },
  ]);
}

async function unregister(host) {
  await chrome.scripting.unregisterContentScripts({ ids: [idFor(host)] }).catch(() => {});
}

/**
 * Make the registrations match the list, in both directions.
 *
 * Needed because the two can drift apart: a registration made with
 * `persistAcrossSessions` survives a browser restart but not the extension
 * being reloaded from disk, and a host whose Chrome permission the owner
 * revoked in the extensions page leaves a registration that can no longer run.
 */
async function sync() {
  const hosts = await watchedHosts();
  const granted = [];
  for (const host of hosts) {
    const ok = await chrome.permissions.contains({ origins: [`https://${host}/*`] }).catch(() => false);
    if (ok) granted.push(host);
    else await unregister(host);
  }
  if (granted.length !== hosts.length) await chrome.storage.local.set({ watched: granted });
  for (const host of granted) await register(host);
}

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    const { hubUrl, token } = self.JARVIS_RECORD_CONFIG ?? {};
    if (hubUrl && token) await chrome.storage.local.set({ hubUrl: hubUrl.replace(/\/+$/, ""), token });
    else chrome.runtime.openOptionsPage();
    return;
  }
  // An update keeps the list; the registrations may not have survived it.
  await sync();
});

chrome.runtime.onStartup.addListener(() => void sync());

async function hub() {
  const { hubUrl, token } = await chrome.storage.local.get(["hubUrl", "token"]);
  return { hubUrl: (hubUrl || "").replace(/\/+$/, ""), token: token || "" };
}

async function api(path, token, hubUrl, init = {}) {
  const res = await fetch(`${hubUrl}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `${path} failed (${res.status})`);
  return data;
}

/**
 * What the watcher saw → the owner's capture inbox.
 *
 * The filter on `map[f.ref]` is the safety property, not a tidiness measure: a
 * value the matcher cannot place in the Life Record is never sent anywhere. A
 * card number, a CVV, an answer to a security question or anything else this
 * app has no field for stays in the page it was typed into.
 */
async function pushWatched(page) {
  const { hubUrl, token } = await hub();
  if (!hubUrl || !token) return { saved: 0, reason: "not connected" };

  const fields = (page.fields ?? []).filter((f) => f.value);
  if (!fields.length) return { saved: 0, reason: "nothing filled in" };

  const { map, by } = await api("/api/jarvis/record/map", token, hubUrl, {
    method: "POST",
    body: JSON.stringify({ domain: page.site, fields: page.fields }),
  });

  const values = fields
    .filter((f) => map[f.ref])
    .map((f) => ({
      key: map[f.ref],
      value: f.value,
      label: f.label || f.placeholder || f.name,
      by: by?.[f.ref] ?? "name",
      confidence: by?.[f.ref] === "autocomplete" ? 1 : by?.[f.ref] === "model" ? 0.6 : 0.7,
    }));

  if (!values.length) return { saved: 0, reason: "nothing matched your Record" };

  const result = await api("/api/jarvis/record/capture/push", token, hubUrl, {
    method: "POST",
    body: JSON.stringify({ site: page.site, title: page.title, values, watched: true }),
  });
  return { saved: result.saved ?? values.length };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === "watched") {
    // Only from a page we actually registered for. A message claiming to be
    // from a watched site is not evidence that it is one.
    const host = (() => {
      try {
        return new URL(sender?.url ?? "").hostname;
      } catch {
        return "";
      }
    })();
    void watchedHosts()
      .then(async (hosts) => (host && hosts.includes(host) ? pushWatched(msg.page ?? {}) : { saved: 0, reason: "not watched" }))
      .then((r) => reply(r))
      .catch((e) => reply({ saved: 0, error: e.message }));
    return true;
  }

  if (msg?.type === "watch") {
    void (async () => {
      const host = String(msg.host ?? "");
      if (!host) return reply({ error: "No site." });
      const hosts = await watchedHosts();
      if (msg.on) {
        await chrome.storage.local.set({ watched: [...new Set([...hosts, host])] });
        await register(host);
      } else {
        await chrome.storage.local.set({ watched: hosts.filter((h) => h !== host) });
        await unregister(host);
        // The Chrome permission is left alone on purpose: revoking it would
        // make switching the site back on another prompt, and the owner may
        // only be pausing it. The extensions page is where they take it away.
      }
      reply({ ok: true, watching: msg.on === true });
    })();
    return true;
  }

  return false;
});
