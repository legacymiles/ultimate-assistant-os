import { chromium } from 'playwright';
import http from 'node:http';

const browsers = new Map();

async function ensure(port) {
  const key = String(port || 9222);
  const existing = browsers.get(key);
  if (existing && existing.isConnected()) return existing;
  const b = await chromium.connectOverCDP('http://127.0.0.1:' + key);
  browsers.set(key, b);
  return b;
}

async function getPage(b) {
  const ctx = b.contexts()[0] ?? await b.newContext();
  const pages = ctx.pages().filter(p => p.url() !== '' && !p.isClosed());
  if (pages.length) return pages[pages.length - 1];
  return await ctx.newPage();
}

async function findPage(b, match) {
  const ctx = b.contexts()[0] ?? await b.newContext();
  const pages = ctx.pages().filter(p => !p.isClosed());
  const p = pages.find(x => x.url().includes(match));
  if (!p) throw new Error('no page matching ' + match + ' ; pages=' + pages.map(x=>x.url()).join(','));
  return p;
}
async function handle(cmd) {
  const b = await ensure(cmd.port);
  if (cmd.action === 'status') {
    const ctx = b.contexts()[0];
    return {
      connected: b.isConnected(),
      pages: ctx ? ctx.pages().map(p => ({ url: p.url(), title: '' })) : []
    };
  }
  const ctx = b.contexts()[0] ?? await b.newContext();
  switch (cmd.action) {
    case 'goto': {
      const p = await getPage(b);
      await p.bringToFront();
      const resp = await p.goto(cmd.url, { waitUntil: cmd.waitUntil || 'domcontentloaded', timeout: cmd.timeout || 60000 });
      if (cmd.settle) await p.waitForTimeout(cmd.settle);
      await p.bringToFront();
      return { url: p.url(), title: await p.title(), status: resp ? resp.status() : null };
    }
    case 'newtab': {
      const p = await ctx.newPage();
      await p.goto(cmd.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await p.bringToFront();
      return { url: p.url(), title: await p.title() };
    }
    case 'shot': {
      const p = await getPage(b);
      await p.bringToFront();
      if (cmd.settle) await p.waitForTimeout(cmd.settle);
      await p.screenshot({ path: cmd.path, fullPage: !!cmd.full });
      return { path: cmd.path, url: p.url(), title: await p.title() };
    }
    case 'eval': {
      const p = await getPage(b);
      const r = await p.evaluate(new Function('return (' + cmd.js + ')'));
      return { result: r };
    }
    case 'text': {
      const p = await getPage(b);
      const t = await p.locator(cmd.selector || 'body').first().innerText({ timeout: cmd.timeout || 15000 });
      return { text: t, url: p.url() };
    }
    case 'click': {
      const p = await getPage(b);
      const l = p.locator(cmd.selector).first();
      await l.waitFor({ state: 'visible', timeout: cmd.timeout || 20000 });
      if (cmd.force) await l.click({ force: true });
      else await l.click();
      await p.waitForTimeout(cmd.settle || 1500);
      return { url: p.url(), title: await p.title() };
    }
    case 'fill': {
      const p = await getPage(b);
      const l = p.locator(cmd.selector).first();
      await l.waitFor({ state: 'visible', timeout: cmd.timeout || 20000 });
      await l.fill(cmd.value || '');
      if (cmd.settle) await p.waitForTimeout(cmd.settle);
      return { ok: true, url: p.url() };
    }
    case 'links': {
      const p = await getPage(b);
      const ls = await p.$$eval('a', as => as.map(a => ({ t: (a.innerText||'').trim().slice(0,80), h: a.href })).filter(x => x.t));
      return { links: ls };
    }
    case 'evalOn': {
      const target = await findPage(b, cmd.match);
      const r2 = await target.evaluate(new Function('return (' + cmd.js + ')'));
      return { result: r2, url: target.url() };
    }
    case 'shotOn': {
      const target2 = await findPage(b, cmd.match);
      await target2.screenshot({ path: cmd.path, fullPage: !!cmd.full });
      return { path: cmd.path, url: target2.url() };
    }
    case 'gotold': {
      const existing = await findPage(b, cmd.match);
      await existing.bringToFront();
      await existing.goto(cmd.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await existing.waitForTimeout(cmd.settle || 2000);
      return { url: existing.url(), title: await existing.title() };
    }
    case 'press': {
      const p = await getPage(b);
      await p.bringToFront();
      if (cmd.selector) { await p.locator(cmd.selector).first().focus(); }
      await p.keyboard.press(cmd.key);
      if (cmd.settle) await p.waitForTimeout(cmd.settle);
      return { ok: true, url: p.url() };
    }
    case 'type': {
      const p = await getPage(b);
      await p.bringToFront();
      const l = p.locator(cmd.selector).first();
      await l.waitFor({ state: 'visible', timeout: 20000 });
      await l.click();
      await p.keyboard.press('Control+A');
      await p.keyboard.type(cmd.value || '');
      if (cmd.settle) await p.waitForTimeout(cmd.settle);
      return { ok: true, url: p.url() };
    }    default: throw new Error('unknown action ' + cmd.action);
  }
}

const srv = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/ping') { res.writeHead(200); return res.end('pong'); }
  let body = '';
  for await (const c of req) body += c;
  try {
    const cmd = JSON.parse(body || '{}');
    const out = await handle(cmd);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, ...out }));
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: e.message.split('\n')[0] }));
  }
});
srv.listen(9333, '127.0.0.1', () => console.log('DRIVER listening on 9333'));


