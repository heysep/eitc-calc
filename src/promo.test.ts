import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 지키려는 것(2차 — 알림 설정하기, 2026-12-06):
 * 1. 알림이 켜졌을 때(새로 동의·이미 동의)만, 한 세션에 많아야 한 번 지급을 부른다. 거절·토스 밖은 부르지 않는다
 * 2. «받았음»은 성공·4113 일 때만 남는다 — 시작 전(4109)에 켠 사람이 영영 못 받는 일이 없게
 * 3. 리뷰 시트는 지급이 성공한 뒤에만, 토스트가 보일 만큼 뒤에 연다 — 리뷰는 지급 조건이 아니다
 * 4. 실패해도 예외가 밖으로 새지 않는다
 * 5. 광고 호출의 자리·순서를 건드리지 않고, 광고 시청을 지급에 엮지 않는다
 */

const grantCalls: { promotionCode: string; amount: number }[] = [];
let grantImpl: () => Promise<{ key: string }> = async () => ({ key: 'k' });
let supportedImpl: () => boolean = () => true;
const reviewAsks: number[] = [];

vi.mock('@apps-in-toss/web-framework', () => {
  const grantReward = Object.assign(
    (p: { promotionCode: string; amount: number }) => {
      grantCalls.push(p);
      return grantImpl();
    },
    { isSupported: () => supportedImpl() }
  );
  return { Promotion: { grantReward } };
});
vi.mock('./review', () => ({ askReviewAfterReward: () => void reviewAsks.push(Date.now()) }));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const {
  PROMO_AMOUNT,
  PROMO_BASE,
  PROMO_CALL_UNTIL,
  PROMO_CODE,
  REVIEW_AFTER_GRANT_MS,
  __resetPromo,
  markFor,
  notePromoAgreement,
  shouldGrant,
} = await import('./promo');

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** 비동기 지급이 끝나기를 기다린다(리뷰 타이머는 흘리지 않는다) */
async function flush() {
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  grantCalls.length = 0;
  reviewAsks.length = 0;
  grantImpl = async () => ({ key: 'k' });
  supportedImpl = () => true;
  store.clear();
  __resetPromo();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('지급 판정(순수 함수)', () => {
  const base = {
    agreement: 'newAgreement',
    mark: null,
    triedThisSession: false,
    now: Date.parse('2026-12-10T12:00:00+09:00'),
  } as const;

  it('새로 동의했거나 이미 동의한 상태면 부른다', () => {
    expect(shouldGrant(base)).toBe(true);
    expect(shouldGrant({ ...base, agreement: 'alreadyAgreed' })).toBe(true);
  });

  it('거절했거나 결과가 없으면(토스 밖·구버전) 부르지 않는다', () => {
    expect(shouldGrant({ ...base, agreement: 'agreementRejected' })).toBe(false);
    expect(shouldGrant({ ...base, agreement: undefined })).toBe(false);
  });

  it('이미 받았거나 끝났거나 이번 세션에 이미 불렀으면 부르지 않는다', () => {
    expect(shouldGrant({ ...base, mark: 'granted' })).toBe(false);
    expect(shouldGrant({ ...base, mark: 'ended' })).toBe(false);
    expect(shouldGrant({ ...base, triedThisSession: true })).toBe(false);
  });

  it('호출 마감 뒤에는 부르지 않는다', () => {
    expect(shouldGrant({ ...base, now: PROMO_CALL_UNTIL })).toBe(true);
    expect(shouldGrant({ ...base, now: PROMO_CALL_UNTIL + 1 })).toBe(false);
  });

  it('성공·4113 만 «받았음», 4105 만 «끝남», 나머지는 기록하지 않는다', () => {
    expect(markFor({ ok: true })).toBe('granted');
    expect(markFor({ ok: false, code: '4113' })).toBe('granted');
    expect(markFor({ ok: false, code: '4105' })).toBe('ended');
    for (const code of ['4109', '4112', '4100', '4108', '4110', '4114', 'UNSUPPORTED_APP_VERSION', 'UNKNOWN_ERROR']) {
      expect(markFor({ ok: false, code }), code).toBe(null);
    }
  });
});

describe('지급 흐름', () => {
  it('알림을 켜면 코드·5원으로 한 번 부르고, 토스트가 보인 뒤 리뷰 시트를 한 번 연다', async () => {
    notePromoAgreement('newAgreement');
    await flush();
    expect(grantCalls).toEqual([{ promotionCode: PROMO_CODE, amount: PROMO_AMOUNT }]);
    expect(store.get(`eitc.promo.${PROMO_CODE}`)).toBe('granted');

    // 토스 지급 토스트가 먼저 — 그 사이에는 리뷰를 열지 않는다
    await vi.advanceTimersByTimeAsync(REVIEW_AFTER_GRANT_MS - 1);
    expect(reviewAsks).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(reviewAsks).toHaveLength(1);

    // 같은 세션에 다시 눌러도 다시 부르지 않는다
    notePromoAgreement('alreadyAgreed');
    await vi.advanceTimersByTimeAsync(REVIEW_AFTER_GRANT_MS);
    expect(grantCalls).toHaveLength(1);
    expect(reviewAsks).toHaveLength(1);
  });

  it('이미 알림을 켜 둔 사람도 받는다(혜택탭 미션을 이미 해낸 상태)', async () => {
    notePromoAgreement('alreadyAgreed');
    await flush();
    expect(grantCalls).toHaveLength(1);
  });

  it('거절하면 부르지도, 리뷰를 열지도 않는다', async () => {
    notePromoAgreement('agreementRejected');
    await vi.advanceTimersByTimeAsync(REVIEW_AFTER_GRANT_MS);
    expect(grantCalls).toHaveLength(0);
    expect(reviewAsks).toHaveLength(0);
    expect(store.size).toBe(0);
  });

  it('받은 기기는 다음 세션에도 부르지 않는다', async () => {
    notePromoAgreement('newAgreement');
    await flush();
    __resetPromo(); // 앱을 다시 연 것
    notePromoAgreement('alreadyAgreed');
    await flush();
    expect(grantCalls).toHaveLength(1);
  });

  it('시작 전(4109)에 켠 사람은 기록이 안 남아 다음 세션에 받는다 — 실패한 지급 뒤에는 리뷰를 열지 않는다', async () => {
    grantImpl = async () => {
      throw Object.assign(new Error('프로모션이 실행중이 아니에요'), { code: '4109' });
    };
    notePromoAgreement('newAgreement');
    await vi.advanceTimersByTimeAsync(REVIEW_AFTER_GRANT_MS);
    expect(grantCalls).toHaveLength(1);
    expect(store.size).toBe(0);
    expect(reviewAsks).toHaveLength(0);

    // 프로모션이 시작된 뒤 다시 연 세션
    __resetPromo();
    grantImpl = async () => ({ key: 'k' });
    notePromoAgreement('alreadyAgreed');
    await vi.advanceTimersByTimeAsync(REVIEW_AFTER_GRANT_MS);
    expect(grantCalls).toHaveLength(2);
    expect(store.get(`eitc.promo.${PROMO_CODE}`)).toBe('granted');
    expect(reviewAsks).toHaveLength(1);
  });

  it('토스 밖·구버전이면 부르지 않고, 기록도 남기지 않는다', async () => {
    supportedImpl = () => false;
    notePromoAgreement('newAgreement');
    await flush();
    expect(grantCalls).toHaveLength(0);
    expect(store.size).toBe(0);
  });

  it('isSupported 가 터져도 밖으로 새지 않는다', async () => {
    supportedImpl = () => {
      throw new Error('bridge');
    };
    expect(() => notePromoAgreement('newAgreement')).not.toThrow();
    await expect(flush()).resolves.toBeUndefined();
    expect(grantCalls).toHaveLength(0);
  });
});

describe('배선', () => {
  it('검수 번들은 실제 코드를 쓴다 — TEST_ 는 VITE_PROMO_TEST=1 빌드에서만', () => {
    expect(PROMO_CODE).toBe(PROMO_BASE);
    expect(PROMO_BASE).toBe('01M93GGRZF9TGCVR071Z5BARE8'); // 콘솔 233033
    expect(read('./promo.ts')).toMatch(/import\.meta\.env\.VITE_PROMO_TEST === '1' \? `TEST_\$\{PROMO_BASE\}` : PROMO_BASE/);
  });

  it('1차(232441 «계산하면 5원») 코드는 더 부르지 않는다', () => {
    expect(read('./promo.ts')).not.toMatch(/PROMO_BASE = '01M909MY5YKCQF41AESMWQ7F3V'/);
    expect(read('./App.tsx')).not.toMatch(/notePromoIncomeSettled|내 총급여로 바꿔 보세요/);
  });

  it('금액은 5원(콘솔 1회 최대·1인 하루 한도와 같다)', () => {
    expect(PROMO_AMOUNT).toBe(5);
  });

  it('알림 카드의 「알림 받기」 결과를 그대로 넘긴다', () => {
    const app = read('./App.tsx');
    expect(app).toMatch(/requestNotifyAgreement\(\(result\) => \{[\s\S]*?notePromoAgreement\(result\);/);
    expect(read('./notify.ts')).toMatch(/onEvent: \(e\) => \{[\s\S]*?onDone\(e\?\.type\);/);
  });

  it('광고 호출의 자리는 그대로이고, 광고 시청을 지급에 엮지 않는다', () => {
    const app = read('./App.tsx');
    // 전면은 여전히 두 곳(정착 3회·결과 복사)에서만, 보상형은 일정 보기 한 곳에서만
    expect(app.match(/bumpInterstitial(Settled)?\(/g)).toEqual(['bumpInterstitialSettled(', 'bumpInterstitial(']);
    expect(app.match(/showRewarded\(/g)).toHaveLength(1);
    expect(app.indexOf('notePromoAgreement(')).toBeGreaterThan(-1);
    // 보상형 광고 콜백(onReward)에서 지급을 부르지 않는다
    expect(app).not.toMatch(/onReward:[^}]*notePromo/);
    expect(read('./promo.ts')).not.toMatch(/showRewarded|bumpInterstitial|TossAds|loadFullScreenAd/);
  });

  it('지급 결과로 화면을 바꾸지 않는다 — 알림은 토스 토스트, 보상 문구는 화면에 없다', () => {
    const app = read('./App.tsx');
    expect(app).not.toMatch(/await\s+notePromo|promoDone|setPromo(?!Trace)/);
    // 시험판 진행 줄은 시험 번들(VITE_PROMO_TEST=1)에서만 그린다
    expect(app).toMatch(/\{PROMO_DEBUG && <p className="note">시험판/);
    expect(read('./promoDebug.ts')).toMatch(/export const PROMO_DEBUG = import\.meta\.env\.VITE_PROMO_TEST === '1';/);
    // 주석을 뺀 코드(화면 문구)에 보상 이야기가 없다
    const code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/5원|포인트/);
  });
});
