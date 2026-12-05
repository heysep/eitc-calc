/**
 * 시험 번들(`VITE_PROMO_TEST=1`)에서만 화면 맨 위에 알림 동의 → 지급 과정을 한 줄로 보여 준다.
 * 2026-12-06 폰 시험에서 isTested 가 안 켜졌는데 어디서 막혔는지(동의 시트·동의 결과·지급 오류 코드) 볼 수 없어서 넣었다.
 * 검수 번들에서는 PROMO_DEBUG 가 빌드 시점에 false 로 접혀 아무것도 그리지도 기록하지도 않는다.
 */
export const PROMO_DEBUG = import.meta.env.VITE_PROMO_TEST === '1';

let listener: ((line: string) => void) | undefined;
const steps: string[] = [];

export function promoDebug(step: string): void {
  if (!PROMO_DEBUG) return;
  steps.push(step);
  listener?.(steps.join(' → '));
}

export function onPromoDebug(l: (line: string) => void): void {
  listener = l;
}

/** 오류 객체를 한 줄로 — 코드가 있으면 코드, 없으면 메시지 */
export function describeError(err: unknown): string {
  if (err && typeof err === 'object') {
    const o = err as { code?: unknown; errorCode?: unknown; message?: unknown };
    const code = o.code ?? o.errorCode;
    if (code !== undefined) return String(code);
    if (o.message !== undefined) return String(o.message);
  }
  return String(err);
}
