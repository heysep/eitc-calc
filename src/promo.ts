import { Promotion, type NotificationAgreementResult } from '@apps-in-toss/web-framework';
import { askReviewAfterReward } from './review';
import { promoDebug } from './promoDebug';

/**
 * 행동 보상형 프로모션 실험 2차(2026-12-06 사용자 결정: 「알림 설정하기」로 바꾸고 받으면 리뷰 요청까지).
 * 다음 반기신청 알림을 켠 사람(새로 동의·이미 동의)에게 토스 포인트 5원을 한 번 주고, 받은 직후 토스 리뷰 시트를 한 번 띄운다.
 * 잴 것: 보상 받은 사람 1명이 광고로 5원 넘게 벌어 주는가 + 알림 동의자(3월 반기신청 알림으로 돌아올 사람)가 얼마나 느나.
 *
 * - 「광고 보고」는 조건에 넣지 않았다 — 토스 인앱 광고 정책이 «광고 소비를 보상과 직접 연결하는 구조»를 금지한다
 *   (guide/monetization/in-app-ad, 2026-12-06 확인). 광고 동작(전면·보상형·배너)은 이 파일과 무관하다.
 * - 리뷰는 조건이 아니라 때만 맞춘다. 토스 리뷰 가이드: «보상을 획득한 직후» 호출 권장, «리뷰 요청 노출 여부에 의존해 보상을
 *   지급하는 흐름은 만들지 마세요», 작성 여부는 의도적으로 알려 주지 않는다. 그래서 지급이 먼저고 리뷰는 부르고 잊는다.
 * - 지급 알림은 토스가 띄운다(지급 토스트). 리뷰 시트는 그 토스트가 보이도록 REVIEW_AFTER_GRANT_MS 뒤에 연다.
 * - 거절(agreementRejected)·결과 없음(토스 밖·구버전)이면 부르지 않는다.
 * - 번들이 라이브된 뒤 콘솔에서 시작(RUNNING)하기 전까지는 4109 가 온다. «받았음»은 성공(또는 4113)일 때만 남긴다 —
 *   시작 전에 알림을 켠 사람도 다음 세션에 카드에서 다시 누르면 받는다.
 * - 한 세션에 많아야 한 번 부른다(토스 한도: 사용자당 분당 10회).
 *
 * 콘솔: 프로모션 233033 「근로장려금 신청 알림 설정하면 5원」(2026-12-06 생성, 코드 PROMO_BASE). 혜택탭 미션 「근로장려금 알림설정하기」
 * 5원 · 1회 최대 5원 · 1인 하루 5원 · 예산 1만 원 · 종료 2026-12-13 23:59:59. 1차(232441 「계산하면 5원」)는 이 번들에서 부르지 않는다.
 * 금액은 콘솔의 1회 최대·1인 하루 한도(5원)와 같아야 한다 — 넘기면 4114 로 거절된다.
 * 테스트 번들(`VITE_PROMO_TEST=1`)만 `TEST_` 코드를 쓴다 — 시작 전 TEST_ 지급 1회 성공(isTested)이 필요하다.
 * 검수 번들은 env 없이 빌드한다(기본값이 실제 코드라 env 를 빠뜨려도 검수 번들은 맞다).
 *
 * 못 막는 것: 기기 저장소를 지우면 같은 사람이 다시 받을 수 있다. 서버 한도는 «1인 하루 5원»이라
 * 기간 동안 한 사람이 하루 5원씩 받을 수 있다(1인 1회는 이 기기 기록으로만 지킨다). 알림을 켰다 끄는 것은 막지 못한다.
 */
export const PROMO_BASE = '01M93GGRZF9TGCVR071Z5BARE8';
export const PROMO_AMOUNT = 5;
/** 이 시각이 지나면 부르지 않는다. 콘솔 종료일보다 늦게 둔다 — 끝난 뒤의 호출은 4105 로 막힌다. */
export const PROMO_CALL_UNTIL = Date.parse('2026-12-31T23:59:59+09:00');
/** 지급 성공 뒤 리뷰 시트까지 — 토스 지급 토스트가 먼저 보이게. */
export const REVIEW_AFTER_GRANT_MS = 2_000;

export const PROMO_CODE =
  import.meta.env.VITE_PROMO_TEST === '1' ? `TEST_${PROMO_BASE}` : PROMO_BASE;

/** 기기 기록 — 코드별로 따로 둔다(테스트 번들의 TEST_ 지급이 실제 지급을 막지 않게). */
const STORE_KEY = `eitc.promo.${PROMO_CODE}`;

export type PromoMark = 'granted' | 'ended' | null;

export interface PromoGate {
  /** 알림 동의 시트의 결과. 토스 밖·구버전이면 undefined */
  agreement: NotificationAgreementResult | undefined;
  mark: PromoMark;
  triedThisSession: boolean;
  now: number;
}

/** 알림이 켜진 상태(새로 동의·이미 동의)일 때만 준다 — 혜택탭 미션이 «알림 설정하기»라 이미 켠 사람도 해낸 것이다. */
export function shouldGrant(g: PromoGate): boolean {
  return (
    (g.agreement === 'newAgreement' || g.agreement === 'alreadyAgreed') &&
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

let tried = false;
let reviewTimer: ReturnType<typeof setTimeout> | undefined;

async function grant(agreement: NotificationAgreementResult | undefined): Promise<void> {
  const ok = shouldGrant({
    agreement,
    mark: readMark(),
    triedThisSession: tried,
    now: Date.now(),
  });
  if (!ok) {
    promoDebug(`지급 안 함(결과 ${agreement ?? '없음'}, 기록 ${readMark() ?? '없음'}, 이번 세션 ${tried ? '이미 부름' : '처음'})`);
    return;
  }
  tried = true;
  // 토스 밖·구버전은 부르지 않는다(이 세션은 끝, 기록은 남기지 않음)
  if (!supported()) {
    promoDebug('지급 미지원');
    return;
  }
  promoDebug(`지급 요청 ${PROMO_CODE.slice(0, 9)}…`);
  try {
    await Promotion.grantReward({ promotionCode: PROMO_CODE, amount: PROMO_AMOUNT });
    writeMark(markFor({ ok: true }));
    promoDebug('지급 성공');
  } catch (err) {
    const code = errorCode(err);
    writeMark(markFor({ ok: false, code }));
    promoDebug(`지급 실패 ${code}`);
    console.warn('프로모션 지급 실패', code);
    return;
  }
  // 받은 직후 = 토스 리뷰 가이드가 권하는 때. 조건이 아니다 — 리뷰를 쓰든 말든 이미 지급됐다.
  reviewTimer = setTimeout(() => {
    reviewTimer = undefined;
    askReviewAfterReward();
  }, REVIEW_AFTER_GRANT_MS);
}

/** 알림 카드의 「알림 받기」가 끝났을 때(동의 시트 결과와 함께) 부른다. 실패해도 밖으로 새지 않는다. */
export function notePromoAgreement(agreement: NotificationAgreementResult | undefined): void {
  void grant(agreement);
}

/** 테스트용 — 모듈 상태를 처음으로 되돌린다. */
export function __resetPromo(): void {
  tried = false;
  if (reviewTimer !== undefined) clearTimeout(reviewTimer);
  reviewTimer = undefined;
}
