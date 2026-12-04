/**
 * 알림 카드 문구 — 다음 **반기신청** 창구(SCHEDULE)에서 만든다. 날짜를 손으로 적지 않는다.
 *
 * 9월 반기신청을 손으로 적어 뒀더니 9/15 가 지난 뒤에도 「9월 1일부터 15일까지」를 약속하고 있었다
 * (2026-12-04 발견).
 *
 * 약속은 알림동의문 termsId 115356 「근로장려금 신청 알림」의 범위 안에서만 한다 — 그 동의문의 발송 시점은
 * 「근로장려금 반기신청이 시작하는 날과 마감 사흘 전, 그리고 마감 당일 오전 9시」다. 정기신청(5월)은 동의 범위
 * 밖이라 카드에 넣지 않는다. 여기서 약속하는 시각마다 콘솔에 발송이 예약돼 있어야 한다(notify.ts).
 */
export interface Window {
  kind: string;
  label: string;
  applyFrom: string;
  applyTo: string;
}

function local(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** 로컬 자정 기준 남은 일수. toISOString() 은 UTC 라 하루 어긋난다. */
export function daysUntil(iso: string, now: Date): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((local(iso).getTime() - today.getTime()) / 86_400_000);
}

/** '2027-03-01' → 올해면 「3월 1일」, 다른 해면 「2027년 3월 1일」 */
function md(iso: string, now: Date, withYear = true): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${withYear && y !== now.getFullYear() ? `${y}년 ` : ''}${m}월 ${d}일`;
}

/** 아직 끝나지 않은 반기신청 창구 중 가장 가까운 것. 없으면 null — 카드를 숨긴다. */
export function nextSemiannual<T extends Window>(schedule: readonly T[], now: Date): T | null {
  const open = schedule
    .filter((s) => s.kind.startsWith('semiannual') && daysUntil(s.applyTo, now) >= 0)
    .sort((a, b) => daysUntil(a.applyTo, now) - daysUntil(b.applyTo, now));
  return open[0] ?? null;
}

export function notifyNote(next: Window, now: Date): string {
  const name = next.label.replace(/\s*\(.*\)$/, '');
  const sameMonth = next.applyFrom.slice(0, 7) === next.applyTo.slice(0, 7);
  const end = sameMonth ? `${Number(next.applyTo.slice(8))}일` : md(next.applyTo, now, false);
  if (daysUntil(next.applyFrom, now) > 0) {
    return `${name} 기간은 ${md(next.applyFrom, now)}부터 ${end}까지예요. 시작하는 날, 마감 사흘 전, 마감 당일 오전 9시에 토스 알림으로 알려드릴게요.`;
  }
  const left = daysUntil(next.applyTo, now);
  const when = left > 3 ? '마감 사흘 전과 마감 당일 오전 9시에' : '마감 당일 오전 9시에';
  return `지금 ${name} 기간이에요(${md(next.applyTo, now, false)} 마감). ${when} 토스 알림으로 알려드릴게요.`;
}
