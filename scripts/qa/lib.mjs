import puppeteer from 'puppeteer-core';

export const URL_ = 'http://127.0.0.1:4741/';
export const KEY = 'eitc.input.v1';
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const launch = () =>
  puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
/** 닫기. 윈도우에서는 임시 폴더를 지우느라 몇 분씩 매달릴 때가 있어 5초만 기다린다 */
export const shut = async (browser) => {
  await Promise.race([browser.close(), wait(5_000)]);
  browser.process()?.kill();
};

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
/** 문장 속 값을 눌러 입력창을 연다. what = 「가구 유형」·「1년 소득」·「가구원 재산 합계」·「부양자녀 수」 */
export const openVal = async (p, what) => {
  await p.evaluate((w) => {
    const b = [...document.querySelectorAll('.val')].find((e) => e.getAttribute('aria-label').startsWith(w));
    if (!b) throw new Error('문장에 없는 값: ' + w);
    b.click();
  }, what);
  await wait(300);
};
/** 고르기 입력창에서 n 번째 줄을 누른다 — 누르면 바로 닫힌다 */
export const pick = async (p, what, n) => {
  await openVal(p, what);
  await p.evaluate((i) => document.querySelectorAll('.pick')[i].click(), n);
};
export const calls = (p) => p.evaluate(() => window.__calls ?? []);
