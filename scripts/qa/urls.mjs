// linebreak.mjs 에 줄 주소를 한 줄에 하나씩 찍는다: node <web-harness>/linebreak.mjs --root . $(node scripts/qa/urls.mjs)
import { URL_ } from './lib.mjs';
import { STATES } from './states.mjs';
const u = (state, click = '', open = '') =>
  `${URL_}?in=${encodeURIComponent(state ? STATES[state].saved : '')}&click=${encodeURIComponent(click)}${open && '&open=1'}`;
console.log([
  u(''), u('', '광고 보고', 'o'), u('', '가구 유형'), u('', '1년 소득'), u('', '가구원 재산'), u('', '부양자녀'),
  ...['2-single', '3-dual-max', '4-halved', '5-blocked', '16-zero', '17-huge', '19-odd-won', '20-child-only', '21-child-only-halved', '22-over-child-cap'].map((s) => u(s)),
].join('\n'));
