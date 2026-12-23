// 화면 흐름 검사: node scripts/qa/flow-check.mjs <결과.json> [비교할 이전 결과.json]
// 광고·알림·지급이 언제 불리는지, 무엇이 잠기는지, 저장값이 그대로인지 기록한다. 이전 결과를 주면 똑같은지 본다.
import { readFileSync, writeFileSync } from 'node:fs';
import { KEY, calls, launch, open, shut, openVal, pick, tap, wait } from './lib.mjs';
const [out, base] = process.argv.slice(2);
const b = await launch();
const r = {};
const no = (c, w) => c.filter((x) => !x.startsWith(w));
const edit = async (p, n) => { await pick(p, '가구 유형', n); await wait(1_300); };
const big = (p) => p.evaluate(() => document.querySelector('.big')?.textContent ?? null);
const close = async (p) => { await p.keyboard.press('Escape'); await wait(200); };
/** 입력창을 차례로 열어 물음 순서와 지금 값을 읽는다. 예전 화면의 기록(flow-before.json)과 같은 모양으로 낸다 */
const read = async (p) => {
  const q = [], fields = [], on = [];
  const labels = await p.evaluate(() => [...document.querySelectorAll('.val')].map((e) => e.getAttribute('aria-label').split(' ').slice(0, 2).join(' ')));
  for (const l of labels) {
    await openVal(p, l);
    const s = await p.evaluate(() => ({
      picks: [...document.querySelectorAll('.pick')].map((e) => ({ t: e.querySelector('span').firstChild.textContent.replace(' ', ''), on: e.getAttribute('aria-checked') === 'true' })),
      inputs: [...document.querySelectorAll('.sheet input')].map((e) => e.value),
    }));
    q.push(...s.picks.map((x) => x.t));
    on.push(...s.picks.filter((x) => x.on).map((x) => x.t));
    // 재산 슬라이더는 이번에 새로 생긴 것이라 비교에서 뺀다
    if (l.startsWith('1년')) { q.push('총급여액등', '총급여액등 조절'); fields.push(...s.inputs); }
    if (l.startsWith('가구원')) { q.push('재산 합계'); fields.push(s.inputs[0]); }
    await close(p);
  }
  return { q, fields, on };
};
const listed = (p) => p.evaluate(() => ({ rows: document.querySelectorAll('.evt').length, ad: [...document.querySelectorAll('button')].some((e) => /광고 보고/.test(e.textContent)) }));

{ // 값 바꾸기 → 전면광고: 8초 안에는 안 뜨고, 지난 뒤 다음 조작에서 한 번만
  const p = await open(b);
  r.entry = await calls(p);
  for (const n of [0, 1, 2]) await edit(p, n);
  r.edits3_before8s = no(await calls(p), 'banner');
  await wait(5_500);
  await edit(p, 1); await wait(300);
  r.edit_after8s = no(await calls(p), 'banner');
  for (const n of [0, 1, 2, 0]) await edit(p, n);
  r.more_edits = no(await calls(p), 'banner');
}
{ // 결과 복사 → 전면광고 한 번
  const p = await open(b);
  await tap(p, '복사'); await wait(300);
  r.copy_before8s = no(await calls(p), 'banner');
  await wait(8_500);
  await tap(p, '복사'); await wait(300);
  r.copy_after8s = no(await calls(p), 'banner');
  r.copied = await p.evaluate(() => window.__copied);
}
{ // 보상형: 보기 전에는 잠김, 다 보면 열림
  const p = await open(b);
  r.locked = await listed(p);
  await tap(p, '광고 보고'); await wait(500);
  r.unlocked = await listed(p);
  r.reward_calls = no(await calls(p), 'banner');
}
{ // 보상형을 중간에 닫으면 계속 잠김
  const p = await open(b, { qa: { reward: false } });
  await tap(p, '광고 보고'); await wait(500);
  r.reward_dismissed = await listed(p);
}
{ // 토스 밖
  const p = await open(b, { qa: { ads: false, notify: false, promo: false, review: false } });
  r.outside = { ...(await listed(p)), calls: await calls(p) };
}
{ // 알림 → 지급(끝난 프로모션이면 4105)
  const p = await open(b, { qa: { promoCode: '4105' } });
  await tap(p, '알림 받기'); await wait(2_600);
  r.notify_calls = no(await calls(p), 'banner');
  r.notify_store = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('eitc.promo')));
}
{ // 예전 저장값이 그대로 열리고, 고쳐도 형식이 같다
  const saved = '{"household":"dualEarner","income":25300000,"property":180000000,"children":2}';
  const p = await open(b, { saved });
  const { fields, on } = await read(p);
  r.saved_view = { fields, on };
  r.saved_total = await big(p);
  r.saved_kept = (await p.evaluate((k) => localStorage.getItem(k), KEY)) === saved;
  await edit(p, 1);
  r.saved_after_edit = await p.evaluate((k) => localStorage.getItem(k), KEY);
}
{ // 물음 순서
  const p = await open(b);
  r.questions = (await read(p)).q;
}
{ // 새 화면에만 있는 것: 입력창을 여닫는 것만으로는 광고가 안 뜨고, 끌기·타자는 멈춘 뒤 한 번으로 센다
  const p = await open(b);
  await wait(8_500);
  for (let i = 0; i < 4; i++) { await openVal(p, '1년 소득'); await close(p); }
  await wait(1_300);
  const none = no(await calls(p), 'banner').length;
  await openVal(p, '1년 소득');
  await p.focus('.slider');
  for (let i = 0; i < 12; i++) await p.keyboard.press('ArrowRight'); // 끌기 = 1회
  await wait(1_300);
  await p.focus('.ask-input'); await p.keyboard.type('55'); // 타자 = 2회
  await wait(1_300);
  const two = no(await calls(p), 'banner').length;
  await p.keyboard.press('Enter'); await wait(300);
  const closed = await p.evaluate(() => !document.querySelector('.sheet') && !document.getElementById('root').inert && document.activeElement.className === 'val');
  await edit(p, 1); // 이미 고른 것을 다시 눌러도 예전처럼 1회 = 3회째
  const three = no(await calls(p), 'banner').length;
  const ok = none === 0 && two === 0 && three === 2 && closed;
  console.log(ok ? 'OK  ' : 'DIFF', `입력창: 여닫기 ${none} · 2회 ${two} · 3회 ${three}(load+show) · 엔터로 닫힘 ${closed}`);
  if (!ok) process.exitCode = 1;
}
{ // 새 화면에만 있는 것: 근로장려금 상한을 넘어 자녀장려금만 나올 때의 이름·숫자·신청 기간·복사 글
  const p = await open(b, { saved: '{"household":"singleEarner","income":35000000,"property":100000000,"children":2}' });
  await tap(p, '복사'); await wait(300);
  const got = await p.evaluate(() => [
    document.querySelector('.label').textContent,
    document.querySelector('.big').textContent,
    ...[...document.querySelectorAll('main > .rows > div')].map((e) => e.innerText.replace(/\s*\n\s*/g, ' ')),
    window.__copied.split('\n').slice(0, 2).join(' / '),
  ]);
  const want = ['예상 자녀장려금', '1,716,000원', '근로장려금 대상 아님 소득 3,200만원 이상',
    '신청 기간 정기신청 2027년 5월 1일~31일 129일 뒤 시작', '예상 수령액 1,716,000원 / 자녀장려금 1,716,000원'];
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? 'OK  ' : 'DIFF', '자녀장려금만', ok ? '' : JSON.stringify(got));
  if (!ok) process.exitCode = 1;
}
const pos = {}; // 단추 위치(위에서부터 px) — 비교에서는 «내려가지 않았나»만 본다
for (const width of [320, 390]) {
  const p = await open(b, { width });
  pos[width] = await p.evaluate(() => Object.fromEntries(['복사', '알림 받기', '광고 보고'].map((t) => {
    const e = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(t)).getBoundingClientRect();
    return [t, { top: Math.round(e.top), h: Math.round(e.height), w: Math.round(e.width) }];
  })));
}
await shut(b);
writeFileSync(out, JSON.stringify({ trace: r, pos }, null, 1));
console.log(JSON.stringify(pos));
if (base) {
  const old = JSON.parse(readFileSync(base, 'utf8'));
  let bad = 0;
  // 2026-12-23 자녀장려금을 시행령 별표 11의2 산정표에 맞추며 일부러 바꾼 값. 정확히 이 값이어야 통과한다
  // 근로장려금 1,142,777원은 그대로, 자녀장려금 996,666원 → 1,000,000원
  if (old.trace.saved_total !== '2,139,443원') throw new Error('기준 기록이 바뀌었다');
  old.trace.saved_total = '2,142,777원';
  for (const k of Object.keys(old.trace)) {
    const same = JSON.stringify(old.trace[k]) === JSON.stringify(r[k]);
    if (!same) bad++;
    console.log(same ? 'OK  ' : 'DIFF', k, same ? '' : `\n  전 ${JSON.stringify(old.trace[k])}\n  후 ${JSON.stringify(r[k])}`);
  }
  for (const w of Object.keys(pos)) for (const [t, v] of Object.entries(pos[w])) {
    const lower = v.top > old.pos[w][t].top;
    if (lower) bad++;
    console.log(lower ? 'DIFF' : 'OK  ', `${w}px 「${t}」 위치 ${old.pos[w][t].top} → ${v.top}`);
  }
  console.log(`RESULT: 다른 것 ${bad}`);
  if (bad) process.exitCode = 1;
}
process.exit(); // 정리 중인 브라우저를 기다리지 않는다. 종료 코드는 process.exitCode 그대로
