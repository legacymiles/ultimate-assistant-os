import { chromium } from 'playwright';
const url = process.argv[2] || 'about:blank';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const ctx = browser.contexts()[0] ?? await browser.newContext();
let pages = ctx.pages().filter(p => p.url() !== '');
if (pages.length === 0) {
  pages = [await ctx.newPage()];
}
const page = pages[pages.length - 1];
await page.bringToFront();
try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('nav warn: ' + e.message); }
await page.waitForTimeout(3000);
await page.bringToFront();
console.log('URL=' + page.url());
console.log('TITLE=' + (await page.title()));
const fs = await import('node:fs');
await page.screenshot({ path: process.argv[3], fullPage: false });
await browser.close();
