// 모든 화면 상태를 web-harness 의 재는 코드로 잰다(줄바꿈 + 넘침·탭 크기·글자 크기·대비).
// linebreak.mjs 는 주소 하나의 첫 화면만 재서, 단추를 눌러야 나오는 상태까지 여기서 본다.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, open, shut, wait } from './lib.mjs';
import { STATES } from './states.mjs';
const H = join(homedir(), '.claude/skills/personal/skills/web-harness/scripts');
const { collectOpts, judge, judgeLines } = await import(pathToFileURL(join(H, 'judge.mjs')).href);
const LINE = readFileSync(join(H, 'linebreak-page.js'), 'utf8');
const PAGE = readFileSync(join(H, 'audit-page.js'), 'utf8');
// R14(확대 막기)는 라이브 판부터 쓰던 값이라 뺀다 — index.html 의 면제 주석과 같은 사유
const skip = ['R14'];
const b = await launch();
const n = { FAIL: 0, WARN: 0, NA: 0 };
const seen = new Map();
let measured = 0;
for (const [name, { act, ...opt }] of Object.entries(STATES)) {
  const p = await open(b, opt);
  if (act) { await act(p); await wait(400); }
  for (const w of [320, 344, 360, 375, 390, 412, 430, 480]) {
    await p.setViewport({ width: w, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await wait(150);
    const line = await p.evaluate(`(${LINE})()`);
    if (line.vw !== w || !line.blocks) { n.NA++; console.log('NA', name, w, line.vw, line.blocks); continue; }
    measured++;
    // 화면 밖까지는 안 나가도 줄 밖으로 삐져나온 값(예: 320px 신청 기간 날짜)
    const out = await p.evaluate(() => [...document.querySelectorAll('.card, .rows > div, .line, .pick, .ask-box, .sheet')]
      .filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className || e.tagName} 「${e.innerText.slice(0, 24).replace(/\n/g, ' ')}」`));
    for (const o of out) { n.FAIL++; const k = `[줄 밖 FAIL] ${o}`; seen.set(k, [...(seen.get(k) ?? []), `${name}@${w}`]); }
    const page = await p.evaluate(`(${PAGE})(${JSON.stringify(collectOpts())})`);
    for (const f of [...judgeLines(line, { route: name, vp: `w${w}`, skip }), ...judge(page, { route: name, vp: `w${w}`, kind: 'route', skip })]) {
      n[f.sev]++;
      const k = `[${f.rule} ${f.sev}] ${f.examples?.[0] ?? f.what ?? ''}`;
      seen.set(k, [...(seen.get(k) ?? []), `${name}@${w}`]);
    }
  }
  await p.browserContext().close();
}
await shut(b);
for (const [k, v] of seen) console.log(k, `— ${v.length}번, 예: ${v.slice(0, 2).join(', ')}`);
console.log(`RESULT: FAIL ${n.FAIL} · WARN ${n.WARN} · NA ${n.NA} · 잰 화면 ${measured}`);
process.exitCode = n.FAIL || n.NA ? 1 : 0;
process.exit(); // 정리 중인 브라우저를 기다리지 않는다. 종료 코드는 process.exitCode 그대로
