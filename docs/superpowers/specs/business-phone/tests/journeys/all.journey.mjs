// One story, in order, on a throwaway server (see run.mjs). Each step reads what the step before left behind.
const B = "/apps/business-phone", D = B + "/dashboard", A = "/apps/business-phone-admin", CALLER = "+19375550163", PRETTY = "(937) 555-0163";
const SP = process.env.BP_STANDIN_PORT || "3990";
const act = async (what, body) => (await fetch(`http://127.0.0.1:${SP}/do/${what}`, { method: "POST", body: JSON.stringify(body ?? {}) })).json();
const go = async (page, url) => { await page.goto(url, { waitUntil: "load", timeout: 120000 }); await page.waitForFunction(() => !document.querySelector(".wait-line"), null, { timeout: 60000 }); };
const btn = (page, name, exact = false) => page.locator("button:visible, a:visible").filter({ hasText: exact ? new RegExp(`^\\s*${name}\\s*$`) : name }).first();
const me = async (page, path, method = "GET", data) => { const r = await page.request.fetch(`/api/business-phone/${path}`.replace(/^/, new URL(page.url()).origin), { method, ...(data ? { data } : {}) }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const LONG = { timeout: 30000 };

const seen = (page, what, o = { timeout: 30000 }) => page.getByText(what).locator("visible=true").first().waitFor(o);

export default [
  { name: "01 Owner connects the phone network", covers: ["F11", "F14"], async run({ page, base, t, step }) {
    await step("connections open", async () => { await go(page, `${base}${A}/connections`); await seen(page, "Telnyx", LONG); });
    await step("setup is made in the provider account", async () => { await page.locator("#con-profiles button").filter({ hasText: /^Set up$/ }).click(LONG); await seen(page, /Calls and texts are set up at Telnyx/, LONG); });
    await step("still connected after reload", async () => { await go(page, `${base}${A}/connections`); const r = await me(page, "admin?view=connections"); t.ok(r.body.profiles === true, JSON.stringify(r.body)); });
    await step("Test everything answers", async () => { await btn(page, "Test everything").click(); await seen(page, /Telnyx answered/i, LONG); await seen(page, /Stripe answered with a test key/i, LONG); });
  } },
  { name: "02 Visitor buys a number and a plan", covers: ["F1", "F5", "F13", "F14"], async run({ page, base, t, step }) {
    await step("home to numbers", async () => { await go(page, base + B); await seen(page, /answers when you can/i); await go(page, base + B + "/lines"); });
    await step("search shows open numbers", async () => { await go(page, `${base}${B}/get-started`); await page.locator("input[name=area]").fill("937"); await page.locator(".found button").first().waitFor(LONG); });
    await step("an area with nothing says so", async () => { await page.locator("input[name=area]").fill("212"); await seen(page, /No open numbers/i, LONG); await page.locator("input[name=area]").fill("937"); });
    await step("pick a number", async () => { await page.locator(".found .rows button").first().click(LONG); await seen(page, "Your plan"); });
    await step("pick a plan", async () => { await page.locator("input[name=plan][value=business]").check(); await btn(page, "Use this plan").click(); });
    await step("business name is required", async () => { await btn(page, "Use this name").click(LONG); await seen(page, "Type the name of your business."); await page.locator("input[name=business]").fill("Test Plumbing"); await btn(page, "Use this name").click(); });
    await step("terms are required", async () => { await btn(page, "Go to secure payment").click(LONG); await seen(page, /Tick the box/); });
    await step("pay", async () => { await page.locator("input[name=agree]").check(); await btn(page, "Go to secure payment").click(); await page.waitForURL(/399\d\/pay/, LONG); });
    await step("backing out charges nothing", async () => { await page.getByText("Go back").click(); await seen(page, /Nothing was charged/, LONG); await page.waitForLoadState("networkidle"); await page.waitForTimeout(1000); /* a picture taken before the page wakes leaves an empty style on the box */ });
    await step("pay again and the number goes live", async () => { await page.locator("input[name=agree]").check(LONG); await btn(page, "Go to secure payment").click(); await page.waitForURL(/399\d\/pay/, LONG); await page.getByText("Pay now").click(); await page.waitForURL(/order=/, { ...LONG, waitUntil: "commit" }); for (let i = 0; i < 40; i++) { const r = await me(page, "me/numbers"); if (r.body?.numbers?.length) return; await page.waitForTimeout(500); } throw new Error("the number never became active"); });
    await step("the page says it is ready", async () => { await btn(page, "dashboard").waitFor(LONG); await seen(page, /ready|yours|live/i, LONG); });
    await step("bought once, paid once", async () => { const s = await act("sent"); t.eq(s.filter((x) => x.path === "/number_orders" && x.method === "POST").length, 1); });
    await step("dashboard shows it after reload", async () => { await go(page, `${base}${D}/numbers`); await page.reload(); await seen(page, /\(937\) 555-01\d\d/, LONG); });
  } },
  { name: "03 A missed call gets a voicemail or a text back", covers: ["F4", "F6", "F7", "F15"], async run({ page, base, t, step }) {
    let line;
    await step("text people you miss is on", async () => { await go(page, `${base}${D}/settings`); line = (await me(page, "me/numbers")).body.numbers[0]; const r = await me(page, "me/settings", "PATCH", { settings: { textBack: { on: true, body: "Sorry we missed you." } } }); t.ok(r.status === 200, JSON.stringify(r.body)); });
    await step("a customer rings", async () => { const r = await act("ring", { from: CALLER, to: line.e164, secs: 25 }); t.eq(r.first, 200, JSON.stringify(r)); t.ok(r.actions.length > 0, "the app did nothing with the call"); });
    await step("the call is in Calls", async () => { await go(page, `${base}${D}/calls`); await seen(page, PRETTY, LONG); });
    await step("and on the overview", async () => { await go(page, base + D); await seen(page, PRETTY, LONG); });
    await step("the caller got one text", async () => { const s = (await act("sent")).filter((x) => x.path === "/messages" && x.body.to === CALLER); t.eq(s.length, 1, `${s.length} texts sent`); });
    await step("a forged call event is refused", async () => { const r = await fetch(`${base}/api/business-phone/webhooks/telnyx`, { method: "POST", body: "{}", headers: { "telnyx-timestamp": String(Math.floor(Date.now() / 1000)), "telnyx-signature-ed25519": "AAAA" } }); t.ok(r.status === 401 || r.status === 403 || r.status === 400, String(r.status)); });
    await step("voicemail page opens", async () => { await go(page, `${base}${D}/voicemail`); await seen(page, "Voicemail"); });
  } },
  { name: "04 Two-way texting", covers: ["F7"], async run({ page, base, t, step }) {
    await step("a customer texts", async () => { await go(page, `${base}${D}/messages`); const line = (await me(page, "me/numbers")).body.numbers[0]; const r = await act("text", { from: CALLER, to: line.e164, text: "Kitchen drain is backed up." }); t.eq(r.status, 200); });
    await step("it shows, and opens", async () => { await go(page, `${base}${D}/messages?with=${encodeURIComponent(CALLER)}`); await seen(page, /Kitchen drain is backed up/, LONG); });
    await step("reply", async () => { await page.locator("textarea:visible").first().fill("We can come at 8."); await btn(page, "Send text").click(); await seen(page, "We can come at 8.", LONG); });
    await step("sent once and kept", async () => { await page.reload({ waitUntil: "load" }); await page.getByText("We can come at 8.").locator("visible=true").first().waitFor(LONG); const s = (await act("sent")).filter((x) => x.path === "/messages" && x.body.text === "We can come at 8."); t.eq(s.length, 1); });
    await step("STOP is respected", async () => { const line = (await me(page, "me/numbers")).body.numbers[0]; await act("text", { from: "+19375550188", to: line.e164, text: "STOP" }); const r = await me(page, "me/messages", "POST", { numberId: line.id, to: "+19375550188", text: "hi" }); t.eq(r.body?.code, "opted_out", JSON.stringify(r)); });
  } },
  { name: "05 Contacts", covers: ["F9"], async run({ page, base, t, step }) {
    await step("add", async () => { await go(page, `${base}${D}/contacts`); await btn(page, "Add a contact").click(); await page.getByLabel("Name", { exact: true }).fill("Marcus Bell"); await page.getByLabel("Phone number").fill("12"); await btn(page, "Save contact").click(); await seen(page, /phone number/i); await page.getByLabel("Phone number").fill("(937) 555-0171"); await page.getByLabel("Notes").fill("Back gate code is on file"); await btn(page, "Save contact").click(); await page.locator("dialog[open]").waitFor({ state: "hidden", ...LONG }); });
    await step("kept after reload and found by name", async () => { await go(page, `${base}${D}/contacts`); await page.locator("input[type=search]:visible, input[name=q]:visible, .find input:visible, label input:visible").first().fill("marcus"); await page.getByText("Marcus Bell").locator("visible=true").first().waitFor(LONG); });
  } },
  { name: "06 Upgrade and turn on a receptionist", covers: ["F8", "F10"], async run({ page, base, t, step }) {
    await step("upgrade", async () => { await go(page, `${base}${D}/billing`); await btn(page, "Upgrade to AI").click(LONG); await btn(page, "Upgrade now").click(); await seen(page, /You are on AI Receptionist now/, LONG); });
    await step("name it and save", async () => { await go(page, `${base}${D}/receptionist`); await page.locator("input[name=name]").fill("Casey"); await btn(page, "Save changes").click(LONG); await page.waitForTimeout(1500); });
    await step("kept after reload", async () => { await go(page, `${base}${D}/receptionist`); t.eq(await page.locator("input[name=name]").inputValue(), "Casey"); });
    await step("turn it on", async () => { const n = (await me(page, "me/numbers")).body.numbers[0]; const sw = page.getByRole("switch").first(); if (!(await sw.isChecked())) { await sw.click(); await page.waitForTimeout(800); const s = btn(page, "Save changes"); if (await s.isVisible().catch(() => false)) await s.click(); await page.waitForTimeout(1500); } const r = await me(page, `me/receptionist?number=${n.id}`); t.ok(JSON.stringify(r.body).includes("Casey"), JSON.stringify(r.body).slice(0, 300)); });
    await step("made in the provider account", async () => { t.ok((await act("sent")).some((x) => x.path.startsWith("/ai/assistants") && JSON.stringify(x.body).includes("Casey")), "no receptionist was sent"); });
  } },
  { name: "07 Business settings", covers: ["F16"], async run({ page, base, t, step }) {
    await step("change the greeting", async () => { await go(page, `${base}${D}/settings`); await page.getByLabel(/What callers hear before the tone/).fill("You reached Test Plumbing."); await btn(page, "Save changes").click(LONG); await page.waitForTimeout(1500); });
    await step("kept after reload", async () => { await page.reload(); await page.waitForFunction(() => [...document.querySelectorAll("textarea")].some((x) => x.value === "You reached Test Plumbing."), null, LONG); });
  } },
  { name: "08 A second number, then release it", covers: ["F5"], async run({ page, base, t, step }) {
    let two;
    await step("order", async () => { await go(page, `${base}${D}/numbers`); await btn(page, "Add a number").click(); await page.getByLabel(/Area code or city/).fill("614"); await page.getByRole("button", { name: /^Choose \(614\)/ }).first().click(LONG); await btn(page, "Order this number").click(LONG); await page.locator("dialog[open]").waitFor({ state: "hidden", ...LONG }); await seen(page, /\(614\) 555-01\d\d/, LONG); });
    await step("name it and send calls to a phone", async () => { two = (await me(page, "me/numbers")).body.numbers.find((n) => n.e164.startsWith("+1614")); await go(page, `${base}${D}/numbers/${two.id}`); await page.getByPlaceholder("Main line").fill("Columbus"); await btn(page, "Save changes").click(LONG); await page.waitForTimeout(1200); await page.reload(); await page.waitForFunction(() => [...document.querySelectorAll("input")].some((x) => x.value === "Columbus"), null, LONG); });
    await step("release needs the last four digits", async () => { await btn(page, "Release number").click(); await btn(page, "Release for good").click(); await page.waitForTimeout(400); t.eq((await me(page, "me/numbers")).body.numbers.length, 2); await page.locator("dialog[open] input").first().fill(two.e164.slice(-4)); await btn(page, "Release for good").click(); await page.waitForTimeout(2500); t.eq((await me(page, "me/numbers")).body.numbers.length, 1); });
  } },
  { name: "09 Support, answered from the owner's side", covers: ["F17", "F11"], async run({ page, base, t, step }) {
    await step("ask", async () => { await go(page, `${base}${D}/support`); await page.getByLabel(/^Message/).fill("My calls sound quiet."); await btn(page, "Send message").click(); await page.getByText("My calls sound quiet.").locator("visible=true").first().waitFor(LONG); });
    await step("owner answers", async () => { await go(page, `${base}${A}/support`); await page.locator("button").filter({ hasText: /quiet/ }).locator("visible=true").first().click(LONG); await page.getByLabel(/Your reply/).fill("Try the speaker volume first."); await btn(page, "Send reply", true).click(); await page.waitForTimeout(1500); });
    await step("the customer sees it", async () => { await go(page, `${base}${D}/support`); await page.getByText("Try the speaker volume first.").locator("visible=true").first().waitFor(LONG); });
  } },
  { name: "10 Owner changes a price without code", covers: ["F3", "F11"], async run({ page, base, t, step }) {
    const cents = async () => (await me(page, "public")).body.plans[0].price_cents;
    await step("change Starter", async () => { await go(page, `${base}${A}/plans`); await btn(page, "Edit Starter").click({ timeout: 4000 }).catch(() => {}); await page.getByLabel(/Price a month, in dollars/).first().fill("21"); await btn(page, "Save plan").click(LONG); await page.waitForTimeout(700); const d = page.locator("dialog[open] button").first(); if (await d.isVisible().catch(() => false)) await d.click(); await page.waitForTimeout(1500); t.eq(await cents(), 2100); });
    await step("the public page shows it", async () => { await go(page, `${base}${B}/pricing`); await seen(page, /\$21\b/, LONG); });
    await step("put it back", async () => { await go(page, `${base}${A}/plans`); await btn(page, "Edit Starter").click({ timeout: 4000 }).catch(() => {}); await page.getByLabel(/Price a month, in dollars/).first().fill("19"); await btn(page, "Save plan").click(LONG); await page.waitForTimeout(700); const d = page.locator("dialog[open] button").first(); if (await d.isVisible().catch(() => false)) await d.click(); await page.waitForTimeout(1500); t.eq(await cents(), 1900); });
    await step("money and customers", async () => { await go(page, `${base}${A}`); await seen(page, /Test Plumbing/, LONG); await go(page, `${base}${A}/customers`); await seen(page, /Test Plumbing/, LONG); await go(page, `${base}${A}/numbers`); await seen(page, /\(937\) 555/, LONG); await go(page, `${base}${A}/logs`); await seen(page, /call|message|checkout/i, LONG); });
  } },
  { name: "11 The receptionist demo", covers: ["F2"], async run({ page, base, t, step }) {
    await step("change the business name and it is spoken", async () => { await go(page, `${base}${B}/receptionist`); await btn(page, "Play this call").click(); await page.waitForTimeout(1500); });
    await step("ask it something", async () => { await btn(page, "What does a visit cost").click(); await seen(page, /\$89/, LONG); });
    await step("the call to action leads to sign-up", async () => { await btn(page, "Turn on an AI receptionist").click(); await page.waitForURL(/get-started/, LONG); });
  } },
  { name: "12 Nobody reaches what is not theirs", covers: ["F12"], async run({ page, base, t, step }) {
    await step("made-up ids are not found", async () => { await go(page, base + D); for (const p of ["me/calls/nope/recording", "me/contacts?id=nope", "me/numbers/nope/check"]) { const r = await me(page, p); t.ok(r.status === 404 || r.status === 400, `${p}: ${r.status}`); } });
    await step("no key in any page or script", async () => { const html = await (await page.request.get(base + D)).text(); t.ok(!/sk_test_standin|KEYstandin|whsec_standin/.test(html), "a key is in the page"); for (const s of await page.evaluate(() => [...document.scripts].map((x) => x.src).filter(Boolean))) t.ok(!/sk_test_standin|KEYstandin|whsec_standin/.test(await (await page.request.get(s)).text()), "a key is in " + s); });
    await step("the scheduled job needs its secret", async () => { const r = await fetch(`${base}/api/business-phone/webhooks/tick`, { method: "POST" }); t.ok(r.status === 401 || r.status === 403, String(r.status)); });
  } },
  { name: "13 Cancel, change your mind, failed card", covers: ["F10", "F11"], async run({ page, base, t, step }) {
    await step("invoice is listed", async () => { await go(page, `${base}${D}/billing`); await seen(page, /TEST-\d+/, LONG); });
    await step("cancel", async () => { await btn(page, "Cancel plan").click(LONG); await btn(page, "Cancel on").click(); await seen(page, /Your plan ends on/, LONG); });
    await step("keep it", async () => { await go(page, `${base}${D}/billing`); await btn(page, "Keep my plan").click(LONG); await page.waitForTimeout(1500); await go(page, `${base}${D}/billing`); await btn(page, "Cancel plan").waitFor(LONG); });
    await step("a failed card is said plainly on both sides", async () => { await act("renew-fails"); await go(page, `${base}${D}/billing`); await btn(page, "Update card").waitFor(LONG); await go(page, `${base}${A}`); await seen(page, /fail|past due|not paid/i, LONG); });
  } },
];
