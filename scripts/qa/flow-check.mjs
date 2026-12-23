// 화면 흐름 검사: node scripts/qa/flow-check.mjs <결과.json> [비교할 이전 결과.json]
// 광고·알림·지급이 언제 불리는지, 무엇이 잠기는지, 저장값이 그대로인지 기록한다. 이전 결과를 주면 똑같은지 본다.
import { readFileSync, writeFileSync } from 'node:fs';
import { KEY, calls, launch, open, tap, wait } from './lib.mjs';
const [out, base] = process.argv.slice(2);
const b = await launch();
const r = {};
const no = (c, w) => c.filter((x) => !x.startsWith(w));
const edit = async (p, n) => { await p.evaluate((i) => document.querySelectorAll('.chip')[i].click(), n); await wait(1_300); };
const big = (p) => p.evaluate(() => document.querySelector('.result-big')?.textContent ?? null);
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
  r.saved_view = await p.evaluate(() => ({
    fields: [...document.querySelectorAll('input')].map((e) => e.value),
    on: [...document.querySelectorAll('.chip.on')].map((e) => e.textContent),
  }));
  r.saved_total = await big(p);
  r.saved_kept = (await p.evaluate((k) => localStorage.getItem(k), KEY)) === saved;
  await edit(p, 1);
  r.saved_after_edit = await p.evaluate((k) => localStorage.getItem(k), KEY);
}
{ // 물음 순서
  const p = await open(b);
  r.questions = await p.evaluate(() => [...document.querySelectorAll('.chip, input')].map((e) => e.getAttribute('aria-label') ?? e.textContent));
}
const pos = {}; // 단추 위치(위에서부터 px) — 비교에서는 «내려가지 않았나»만 본다
for (const width of [320, 390]) {
  const p = await open(b, { width });
  pos[width] = await p.evaluate(() => Object.fromEntries(['복사', '알림 받기', '광고 보고'].map((t) => {
    const e = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(t)).getBoundingClientRect();
    return [t, { top: Math.round(e.top), h: Math.round(e.height), w: Math.round(e.width) }];
  })));
}
await b.close();
writeFileSync(out, JSON.stringify({ trace: r, pos }, null, 1));
console.log(JSON.stringify(pos));
if (base) {
  const old = JSON.parse(readFileSync(base, 'utf8'));
  let bad = 0;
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
