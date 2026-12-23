import puppeteer from 'puppeteer-core';

export const URL_ = 'http://127.0.0.1:4626/';
export const KEY = 'eitc.input.v1';
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const launch = () =>
  puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });

/** 새 사용자(빈 저장소)로 연다. saved = 예전 저장값, now = 오늘 날짜, qa = 가짜 토스 상황 */
export async function open(browser, { width = 390, height = 844, saved, store = {}, now = '2026-12-23T10:00:00+09:00', qa = {} } = {}) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
  await p.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.evaluateOnNewDocument((s, t, q) => {
    for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    window.__qa = q;
    const Real = Date, shift = Real.parse(t) - Real.now();
    window.Date = class extends Real {
      constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
      static now() { return Real.now() + shift; }
    };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copied = x; } }, configurable: true });
  }, { ...store, ...(saved ? { [KEY]: saved } : {}) }, now, qa);
  await p.goto(URL_, { waitUntil: 'networkidle0' });
  await p.evaluate(() => document.fonts.ready);
  await wait(400);
  return p;
}

/** 글자에 맞는 단추를 누른다. 없으면 실패 */
export const tap = (p, re) => p.evaluate((src) => {
  const b = [...document.querySelectorAll('button')].find((e) => new RegExp(src).test(e.textContent));
  if (!b) throw new Error('단추 없음: ' + src);
  b.click();
}, re);
export const calls = (p) => p.evaluate(() => window.__calls ?? []);
