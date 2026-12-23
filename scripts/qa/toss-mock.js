// 화면 검사용 가짜 토스 SDK. scripts/qa/vite.config.ts 로 띄운 서버에서만 쓰고 배포 번들에는 들어가지 않는다.
// 부른 것을 window.__calls 에 순서대로 남긴다. window.__qa 로 상황을 바꾼다.
const qa = () => window.__qa ?? {};
const log = (name, arg) => (window.__calls ??= []).push(arg === undefined ? name : `${name} ${JSON.stringify(arg)}`);
const later = (f) => setTimeout(f, 50);
const withSupport = (fn, key) => Object.assign(fn, { isSupported: () => qa()[key] !== false });

export const TossAds = {
  initialize: withSupport(({ callbacks }) => { log('banner.init'); later(() => callbacks.onInitialized()); }, 'ads'),
  attachBanner: (id, el, opt) => {
    log('banner.attach', { id, ...opt });
    el.style.cssText = 'width:100%;min-width:280px;height:96px;display:flex;align-items:center;justify-content:center;color:#56606c;font-size:14px';
    el.textContent = '배너 광고 자리';
    return { destroy: () => { el.textContent = ''; } };
  },
};
export function loadFullScreenAd({ options, onEvent }) { log('full.load', options); later(() => onEvent({ type: 'loaded' })); }
export function showFullScreenAd({ options }) { log('full.show', options); }
export const GoogleAdMob = {
  loadAppsInTossAdMob: withSupport(({ options, onEvent }) => { log('reward.load', options); later(() => onEvent({ type: 'loaded' })); }, 'ads'),
  showAppsInTossAdMob: withSupport(({ options, onEvent }) => {
    log('reward.show', options);
    later(() => { if (qa().reward !== false) onEvent({ type: 'userEarnedReward' }); onEvent({ type: 'dismissed' }); });
  }, 'ads'),
};
export const Notification = {
  requestAgreement: withSupport(({ options, onEvent }) => { log('notify.request', options); later(() => onEvent({ type: 'newAgreement' })); }, 'notify'),
};
export const Promotion = {
  grantReward: withSupport(async (p) => {
    log('promo.grant', p);
    if (qa().promoCode) throw Object.assign(new Error('promo'), { code: qa().promoCode });
    return { key: 'k' };
  }, 'promo'),
};
export const Review = { request: withSupport(async () => { log('review.request'); }, 'review') };
export function openURL(u) { log('openURL', u); }

/* 주소만으로 화면을 여는 길(linebreak.mjs 는 누를 수 없다): ?in=<저장값 JSON>&click=이름,이름&open=1. 주소 목록은 urls.mjs */
const q = new URLSearchParams(location.search);
if (q.has('in')) {
  localStorage.clear();
  if (q.get('in')) localStorage.setItem('eitc.input.v1', q.get('in'));
  window.addEventListener('load', async () => {
    for (const t of (q.get('click') ?? '').split(',').filter(Boolean)) {
      await new Promise((r) => setTimeout(r, 150));
      [...document.querySelectorAll('button')].find((b) => `${b.ariaLabel ?? ''} ${b.innerText}`.includes(t))?.click();
    }
    await new Promise((r) => setTimeout(r, 200));
    if (q.has('open')) document.querySelectorAll('details').forEach((d) => (d.open = true));
  });
}
