// 캡처·점검이 함께 쓰는 화면 상태
import { tap } from './lib.mjs';
const inp = (household, income, property, children) => JSON.stringify({ household, income, property, children });
export const STATES = {
  '1-first': {},
  '2-single': { saved: inp('single', 12_000_000, 50_000_000, 0) },
  '3-dual-max': { saved: inp('dualEarner', 12_000_000, 100_000_000, 4) },
  '4-halved': { saved: inp('singleEarner', 10_000_000, 200_000_000, 2) },
  '5-blocked': { saved: inp('singleEarner', 35_000_000, 300_000_000, 1) },
  '6-unlocked': { act: (p) => tap(p, '광고 보고') },
  '7-copied': { act: (p) => tap(p, '복사') },
  '8-notify-closed': { act: (p) => tap(p, '괜찮아요') },
  '11-basis-open': { act: (p) => p.evaluate(() => document.querySelector('summary')?.click()) },
  '9-outside-toss': { qa: { ads: false, notify: false, promo: false, review: false } },
  '10-in-window': { now: '2027-03-05T10:00:00+09:00' },
};
