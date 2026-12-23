// 화면 캡처(전체 길이): node scripts/qa/shots.mjs [after-sentence] [폭…]   — 서버를 먼저 띄운다
import { launch, open, shut, wait } from './lib.mjs';
import { STATES } from './states.mjs';
const [tag = 'after-sentence', ...ws] = process.argv.slice(2);
const b = await launch();
for (const width of ws.length ? ws.map(Number) : [390]) {
  for (const [name, { act, ...opt }] of Object.entries(STATES)) {
    const p = await open(b, { width, ...opt });
    if (act) { await act(p); await wait(500); }
    const file = `design/qa-cleanup/${tag}-${name}-${width}`;
    if (name === '1-first') await p.screenshot({ path: `${file}-fold.png` });
    if (name.includes('sheet')) { // 입력창은 화면 바닥에 붙는다 — 보이는 그대로 찍는다
      await p.screenshot({ path: `${file}.png` });
      await p.browserContext().close();
      continue;
    }
    // 전체 길이 — 붙어 다니는 배너가 가운데를 가리지 않게 화면 자체를 길게 늘려 찍는다
    const height = await p.evaluate(() => document.documentElement.scrollHeight);
    await p.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await wait(200);
    await p.screenshot({ path: `${file}.png` });
    await p.browserContext().close();
  }
}
await shut(b);
process.exit(); // 정리 중인 브라우저를 기다리지 않는다. 종료 코드는 process.exitCode 그대로
