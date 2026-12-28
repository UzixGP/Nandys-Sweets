// End-to-end QA for the built site, driven through Chrome's DevTools protocol (no extra dependencies).
//
// Usage:
//   npm run build && npx next start -p 3124      (in another terminal / background)
//   node scripts/qa.mjs [screenshotDir]           (default: .qa/)
//
// Env: QA_BASE (default http://localhost:3124), CHROME (path to Chrome/Edge if not auto-detected).
// Prints PASS/FAIL per check, saves screenshots, exits 1 if anything failed.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.QA_BASE ?? "http://localhost:3124";
const OUT = path.resolve(process.argv[2] ?? ".qa");
const PORT = 9333;
const CHROME =
  process.env.CHROME ??
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find((p) => existsSync(p));

if (!CHROME) throw new Error("Chrome/Edge not found. Set CHROME=/path/to/browser.");
await mkdir(OUT, { recursive: true });

let failures = 0;
const check = (ok, label, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  →  ${detail}` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- HTTP checks (no browser) ---
const head = async (p) => fetch(BASE + p, { redirect: "manual" });
const root = await head("/");
check(root.status === 307 && root.headers.get("location")?.endsWith("/es"), "/ redirects to /es");
for (const lang of ["es", "en"]) {
  for (const page of ["", "/menu", "/gallery", "/custom-cakes", "/about", "/contact"]) {
    const res = await head(`/${lang}${page}`);
    check(res.status === 200, `GET /${lang}${page}`, String(res.status));
  }
}
check((await head("/og.png")).status === 200, "GET /og.png (share image)");

// --- Security checks ---
const page = await head("/es");
check(/frame-ancestors 'none'/.test(page.headers.get("content-security-policy") ?? ""), "CSP header present");
check(page.headers.get("x-frame-options") === "DENY", "X-Frame-Options: DENY");
check(page.headers.get("x-content-type-options") === "nosniff", "X-Content-Type-Options: nosniff");
check(!page.headers.has("x-powered-by"), "no X-Powered-By header");
for (const p of ["/.env", "/.git/config", "/package.json", "/CLAUDE.md"]) {
  check((await head(p)).status === 404, `not exposed: ${p}`);
}
for (const p of ["//evil.com", "/\\evil.com"]) {
  const location = (await head(p)).headers.get("location") ?? "";
  check(!location || new URL(location, BASE).origin === new URL(BASE).origin, `no open redirect: ${p}`, location);
}
const ssrf = await head("/_next/image?url=https%3A%2F%2Fevil.com%2Fx.png&w=640&q=75");
check(ssrf.status === 400, "image optimizer rejects outside URLs", String(ssrf.status));

// --- Browser checks ---
const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${path.join(OUT, ".chrome-profile")}`, "about:blank",
]);
let target;
for (let i = 0; i < 40 && !target; i++) {
  await sleep(250);
  try {
    target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page");
  } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let msgId = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg), pending.delete(msg.id);
};
const send = (method, params = {}) =>
  new Promise((r) => {
    const id = ++msgId;
    pending.set(id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
const js = async (expression) =>
  (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
let screen = { width: 1280, height: 900, mobile: false };
const viewport = (width, height, mobile) => {
  screen = { width, height, mobile };
  return send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
};
const go = async (p) => {
  await send("Page.navigate", { url: BASE + p });
  await sleep(2500);
};
// Full-page screenshot. The window is stretched to the page's full height first, so everything is "in view"
// and the scroll-driven fade-ins (.reveal) have finished; otherwise content below the fold would be blank.
const shot = async (name) => {
  const height = await js("document.documentElement.scrollHeight");
  const width = await js("document.documentElement.clientWidth");
  await send("Emulation.setDeviceMetricsOverride", { ...screen, height, deviceScaleFactor: 1 });
  await sleep(500);
  const hidden = await js(
    "[...document.querySelectorAll('.reveal')].filter(e => Number(getComputedStyle(e).opacity) < 0.99).length",
  );
  check(hidden === 0, `fade-in content is fully visible once in view: ${name}`, `${hidden} still faded`);
  const { result } = await send("Page.captureScreenshot", {
    format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 },
  });
  await writeFile(path.join(OUT, `${name}.png`), Buffer.from(result.data, "base64"));
  await viewport(screen.width, screen.height, screen.mobile);
};
// Heading accents are written "*word*" in the dictionaries; the markers must never reach the page.
const noAsterisks = async (p) =>
  check(
    !(await js("document.title.includes('*') || document.querySelector('main').innerText.includes('*')")),
    `no accent markers (*) leak into the text: ${p}`,
  );
// Sets a React-controlled input/select's value the way a user would (selects only react to "change").
const setValue = (id, value) =>
  js(`(() => { const el = document.getElementById(${JSON.stringify(id)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true })); return true })()`);
const errorIds = () =>
  js("[...document.querySelectorAll('[id$=-error]')].map(e => e.id.replace('cake-','').replace('-error',''))");

await send("Page.enable");
await send("Runtime.enable");
// Record anything the Content-Security-Policy blocks, on every page we visit.
await send("Page.addScriptToEvaluateOnNewDocument", {
  source: `window.__csp = []; document.addEventListener('securitypolicyviolation',
    e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));`,
});
const cspViolations = [];
const collectCsp = async (p) => {
  for (const v of (await js("window.__csp || []")) ?? []) cspViolations.push(`${p}: ${v}`);
};

// Mobile layout: no sideways scroll on any page.
await viewport(375, 812, true);
for (const p of ["/es", "/es/menu", "/es/gallery", "/es/custom-cakes", "/es/contact", "/en/about"]) {
  await go(p);
  const [scroll, client] = await js("[document.documentElement.scrollWidth, document.documentElement.clientWidth]");
  check(scroll <= client, `no horizontal scroll at 375px: ${p}`, `${scroll} vs ${client}`);
  await noAsterisks(p);
  await shot(`mobile${p.replaceAll("/", "-")}`);
  await collectCsp(p);
}

// Home page: occasions band, earliest-date badge, script accent, and no photo shown twice.
await go("/es");
check((await js("document.querySelectorAll('.marquee-track li').length")) >= 3, "occasions band on the home page");
// The band must follow the page's scrolling (it froze once when a wrapper became its scroll container).
const bandShift = await js(`(async () => {
  const track = document.querySelector('.marquee-track');
  const at = async (y) => { scrollTo(0, y); await new Promise(r => setTimeout(r, 300)); return getComputedStyle(track).transform; };
  const top = track.getBoundingClientRect().top + scrollY;
  const a = await at(Math.max(0, top - innerHeight + 50)), b = await at(top);
  scrollTo(0, 0);
  return [a, b];
})()`);
check(
  bandShift[0] !== bandShift[1],
  "occasions band slides as the page scrolls",
  bandShift.join(" → "),
);
const badgeDate = await js("document.querySelector('[data-earliest]')?.dataset.earliest || ''");
const badgeText = await js("document.querySelector('[data-earliest]')?.innerText || ''");
check(/^\d{4}-\d{2}-\d{2}$/.test(badgeDate) && /\d/.test(badgeText), "earliest-date badge shows a date", badgeText.split("\n")[0]);
check(
  /Dancing/.test(await js("getComputedStyle(document.querySelector('h1 .accent')).fontFamily")),
  "hero accent word uses the script font",
);
const homePhotos = await js(`[...document.querySelectorAll('main img')]
  .filter(img => !img.closest('div[aria-hidden].pointer-events-none'))
  .map(img => new URL(img.currentSrc || img.src, location.href).searchParams.get('url') || img.src)`);
check(
  homePhotos.length > 0 && new Set(homePhotos).size === homePhotos.length,
  "home page shows each photo once (hero, cards, gallery preview)",
  `${homePhotos.length} photos, ${new Set(homePhotos).size} unique`,
);

// Menu: no section heading that just repeats a dessert card's name.
await go("/es/menu");
const repeated = await js(`(() => {
  const cards = new Set([...document.querySelectorAll('main article h3')].map(h => h.textContent.trim()));
  return [...document.querySelectorAll('main h2')].map(h => h.textContent.trim()).filter(t => cards.has(t));
})()`);
check(repeated.length === 0, "menu headings don't repeat dessert names", repeated.join(", "));

// Custom-cake form.
await go("/es/custom-cakes");
await js("window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; true");
const submit = () => js("document.querySelector('form button[type=submit]').click(); new Promise(r => setTimeout(r, 400))");
await submit();
const pickupErrors = await errorIds();
check(
  ["name", "date", "time", "servings", "flavor"].every((f) => pickupErrors.includes(f)),
  "empty form shows required errors", pickupErrors.join(", "),
);
const slots = await js("[...document.querySelectorAll('#cake-time option')].map(o => o.value).filter(Boolean)");
check(
  slots.length > 1 && slots.every((s) => /^\d{2}:(00|30)$/.test(s)),
  "time options are 30-minute slots",
  `${slots.length} slots, ${slots[0]}–${slots.at(-1)}`,
);
const minDate = await js("document.getElementById('cake-date').min");
check(/^\d{4}-\d{2}-\d{2}$/.test(minDate), "date picker has an earliest date", minDate);
check(minDate === badgeDate, "home badge and form agree on the earliest date", `${badgeDate} vs ${minDate}`);
await setValue("cake-date", new Date().toISOString().slice(0, 10));
await submit();
check(
  (await js("document.getElementById('cake-date-error')?.textContent || ''")).length > 0,
  "today's date is rejected (order notice)",
);
await js("document.querySelector('input[value=delivery]').click(); new Promise(r => setTimeout(r, 300))");
await submit();
check((await errorIds()).includes("address"), "delivery requires an address");
await setValue("cake-name", "QA Test");
await setValue("cake-date", minDate);
await setValue("cake-time", "15:30");
await setValue("cake-address", "123 Main St, East Orange, NJ 07017");
await setValue("cake-servings", "20");
await setValue("cake-flavor", "Tres leches");
await setValue("cake-budget", "$80");
await submit();
const opened = await js("window.__opened[0] || ''");
const message = opened ? decodeURIComponent(new URL(opened).searchParams.get("text")) : "";
check(opened.startsWith("https://wa.me/"), "valid form opens WhatsApp");
check(message.includes("3:30 PM"), "message has 12h time");
check(message.includes("$80") && !message.includes("$$"), "budget sent once as $80");
check(message.includes("123 Main St"), "message includes delivery address");
console.log("\n--- WhatsApp message ---\n" + message + "\n------------------------\n");

// Gallery lightbox.
await viewport(1280, 900, false);
await go("/es/gallery#%E0%A4");
check(
  (await js("document.querySelectorAll('section[aria-labelledby^=album-]').length")) > 0,
  "gallery survives a malformed #hash link",
);
await go("/es/gallery");
await shot("desktop-gallery");
await collectCsp("/es/gallery");
await js("document.querySelector('ul button').click(); new Promise(r => setTimeout(r, 1200))");
const wantThis = await js("document.querySelector('dialog a[href*=\"wa.me\"]')?.href || ''");
check(decodeURIComponent(wantThis).includes("/images/products/"), "lightbox 'Quiero uno así' shares the photo link");

// Home slideshow advances on its own.
await go("/es");
await shot("desktop-home");
await collectCsp("/es");
const currentSlide = () =>
  js(`[...document.querySelectorAll('div[aria-hidden].pointer-events-none')]
      .find(e => e.querySelector('img'))?.querySelector('img.opacity-100')?.src || ''`);
const first = await currentSlide();
await sleep(4600);
const second = await currentSlide();
check(first && second && first !== second, "promo slideshow changes photo (~4s)");

check(cspViolations.length === 0, "Content-Security-Policy blocks nothing the site needs", cspViolations.join(" | "));

ws.close();
chrome.kill();
console.log(`\n${failures ? `✗ ${failures} check(s) failed` : "✓ All checks passed"} · screenshots in ${OUT}`);
process.exit(failures ? 1 : 0);
