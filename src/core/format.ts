/** 화면에 쓰는 금액·날짜 글자. 계산에는 쓰지 않는다. */
export const won = (n: number) => n.toLocaleString('ko-KR');

/** 만원 단위로 짧게 — 22,000,000 → 2,200만원, 240,000,000 → 2억 4,000만원 */
export function man(n: number): string {
  const total = Math.round(n / 10_000);
  const eok = Math.floor(total / 10_000);
  const rest = total % 10_000;
  if (eok === 0) return `${won(rest)}만원`;
  return rest === 0 ? `${eok}억원` : `${eok}억 ${won(rest)}만원`;
}

/** '2027-06-30' → 2027년 6월 30일 */
export function kdate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

/** 같은 달이면 «2027년 3월 1일~15일», 다른 달이면 «2026년 6월 1일~11월 30일» */
export function period(from: string, to: string): string {
  const [y1, m1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  if (y1 !== y2) return `${kdate(from)}~${kdate(to)}`;
  return m1 === m2 ? `${kdate(from)}~${d2}일` : `${kdate(from)}~${m2}월 ${d2}일`;
}

/** «반기신청 하반기분 (2026년 7~12월 소득)» → [«반기신청 하반기분», «2026년 7~12월 소득»] */
export function splitLabel(label: string): [string, string] {
  const m = /^(.*?)\s*\((.*)\)$/.exec(label);
  return m ? [m[1], m[2]] : [label, ''];
}
