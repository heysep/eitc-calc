import { Promotion } from '@apps-in-toss/web-framework';

/**
 * 행동 보상형 프로모션 실험(2026-12-04 사용자 승인: 총예산 1만 원 상한 · 1인 1회 5원 · 7일).
 * 사용자가 총급여를 자기 값으로 바꿔 결과를 본 뒤(조작이 멈춘 뒤) 토스 포인트 5원을 한 번 준다.
 * 잴 것: 보상 받은 사람 1명이 광고로 5원 넘게 벌어 주는가(혜택탭 10초 구경형은 0.5~0.7원이었다).
 *
 * - 지급 알림은 토스가 띄운다(「근로장려금 계산기에서 5원을 지급했어요」 토스트). 화면에 따로 그리지 않는다.
 * - 광고(전면·보상형·배너) 조건과 무관하다. App.patch() 의 전면·리뷰 호출 뒤에 붙을 뿐 그 순서·문턱을 건드리지 않는다.
 * - 실패해도 화면 흐름을 막지 않는다 — 부르고, 결과는 기록만 한다.
 * - 번들이 라이브된 뒤 콘솔에서 프로모션을 시작(RUNNING)하기 전까지는 4109 가 온다.
 *   그래서 «받았음»은 성공(또는 4113 이미 지급)일 때만 기기에 남긴다. 실패를 기록하면 시작 전에 써 본 사람이 영영 못 받는다.
 * - 한 세션에 많아야 한 번 부른다(토스 한도: 사용자당 분당 10회). 키 입력마다 부르지 않는다.
 *
 * 콘솔: 프로모션 232441 「내 총급여로 근로장려금 계산하면 5원」(2026-12-04 생성, 코드 PROMO_BASE — promotion_get 으로 상태 확인).
 * 혜택탭 미션 「근로장려금 계산하기」 5원 · 1회 최대 5원 · 1인 하루 5원 · 예산 4,995원(지갑 잔액 한계, 1만 원까지 증액 예정) · 종료 2026-12-16 23:59:59.
 * 금액은 콘솔의 1회 최대·1인 하루 한도(5원)와 같아야 한다 — 넘기면 4114 로 거절된다.
 * 테스트 번들(`VITE_PROMO_TEST=1`)만 `TEST_` 코드를 쓴다 — 시작 전 TEST_ 지급 1회 성공(isTested)이 필요하다.
 * 검수 번들은 env 없이 빌드한다(기본값이 실제 코드라 env 를 빠뜨려도 검수 번들은 맞다).
 *
 * 못 막는 것: 기기 저장소를 지우면 같은 사람이 다시 받을 수 있다. 서버 한도는 «1인 하루 5원»이라
 * 7일 동안 한 사람이 최대 35원까지 받을 수 있다(1인 1회는 이 기기 기록으로만 지킨다).
 */
export const PROMO_BASE = '01M909MY5YKCQF41AESMWQ7F3V';
export const PROMO_AMOUNT = 5;
/** 이 시각이 지나면 부르지 않는다. 콘솔 종료일보다 늦게 둔다 — 종료일은 시작할 때 다시 맞추고, 끝난 뒤의 호출은 4105 로 막힌다. */
export const PROMO_CALL_UNTIL = Date.parse('2026-12-31T23:59:59+09:00');
/** App 의 기본 총급여. 이 값 그대로면 «자기 값으로 바꿨다»로 보지 않는다. */
export const DEFAULT_INCOME = 20_000_000;
/** 전면 정착(900ms)·리뷰(1,000ms)보다 늦게 — 같은 조작에서 그쪽 판정이 먼저 돈다. */
export const PROMO_SETTLE_MS = 1_500;

export const PROMO_CODE =
  import.meta.env.VITE_PROMO_TEST === '1' ? `TEST_${PROMO_BASE}` : PROMO_BASE;

/** 기기 기록 — 코드별로 따로 둔다(테스트 번들의 TEST_ 지급이 실제 지급을 막지 않게). */
const STORE_KEY = `eitc.promo.${PROMO_CODE}`;

export type PromoMark = 'granted' | 'ended' | null;

export interface PromoGate {
  income: number;
  /** 이번 세션에 사용자가 총급여를 직접 바꿨나(입력칸·슬라이더) */
  touchedIncome: boolean;
  mark: PromoMark;
  triedThisSession: boolean;
  now: number;
}

export function shouldGrant(g: PromoGate): boolean {
  return (
    g.touchedIncome &&
    g.income > 0 &&
    g.income !== DEFAULT_INCOME &&
    g.mark === null &&
    !g.triedThisSession &&
    g.now <= PROMO_CALL_UNTIL
  );
}

/**
 * 지급 결과를 기기에 무엇으로 남길지.
 * - 성공 · 4113(이미 지급됨) → granted: 다시 부르지 않는다
 * - 4105(프로모션 종료) → ended: 다시 부르지 않는다
 * - 그 밖(4109 시작 전·예산 소진, 4112 머니 부족, 4100, 4108, 미지원, 네트워크…) → 남기지 않는다. 다음 세션에 다시 본다
 */
export function markFor(result: { ok: true } | { ok: false; code: string }): PromoMark {
  if (result.ok) return 'granted';
  if (result.code === '4113') return 'granted';
  if (result.code === '4105') return 'ended';
  return null;
}

function readMark(): PromoMark {
  try {
    const v = localStorage.getItem(STORE_KEY);
    return v === 'granted' || v === 'ended' ? v : null;
  } catch {
    return null;
  }
}

function writeMark(m: PromoMark): void {
  if (m === null) return;
  try {
    localStorage.setItem(STORE_KEY, m);
  } catch {
    /* 시크릿 모드 등 — 세션 가드가 남아 있다 */
  }
}

function errorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) return String((err as { code: unknown }).code);
  return 'UNKNOWN_ERROR';
}

function supported(): boolean {
  try {
    return Promotion.grantReward.isSupported() === true;
  } catch {
    return false;
  }
}

let touched = false;
let tried = false;
let latestIncome = 0;
let settleTimer: ReturnType<typeof setTimeout> | undefined;

async function grant(): Promise<void> {
  const ok = shouldGrant({
    income: latestIncome,
    touchedIncome: touched,
    mark: readMark(),
    triedThisSession: tried,
    now: Date.now(),
  });
  if (!ok) return;
  tried = true;
  // 토스 밖·구버전은 부르지 않는다(이 세션은 끝, 기록은 남기지 않음)
  if (!supported()) return;
  try {
    await Promotion.grantReward({ promotionCode: PROMO_CODE, amount: PROMO_AMOUNT });
    writeMark(markFor({ ok: true }));
  } catch (err) {
    const code = errorCode(err);
    writeMark(markFor({ ok: false, code }));
    console.warn('프로모션 지급 실패', code);
  }
}

/**
 * 총급여가 사용자 조작으로 바뀔 때마다 부른다(App.patch). 조작이 PROMO_SETTLE_MS 동안 멈추면 한 번 판정한다 —
 * 슬라이더를 끄는 동안이나 숫자를 치는 도중에는 부르지 않는다.
 */
export function notePromoIncomeSettled(income: number, delay = PROMO_SETTLE_MS): void {
  touched = true;
  latestIncome = income;
  if (settleTimer !== undefined) clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    settleTimer = undefined;
    void grant();
  }, delay);
}

/** 테스트용 — 모듈 상태를 처음으로 되돌린다. */
export function __resetPromo(): void {
  touched = false;
  tried = false;
  latestIncome = 0;
  if (settleTimer !== undefined) clearTimeout(settleTimer);
  settleTimer = undefined;
}
