import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 지키려는 것:
 * 1. 총급여를 직접 바꾸고 조작이 멈춘 뒤에만, 한 세션에 많아야 한 번 지급을 부른다(키 입력·드래그마다 부르지 않는다)
 * 2. «받았음»은 성공·4113 일 때만 남는다 — 시작 전(4109)에 써 본 사람이 영영 못 받는 일이 없게
 * 3. 실패해도 예외가 밖으로 새지 않는다(화면 흐름을 막지 않는다)
 * 4. 광고 호출의 자리·순서를 건드리지 않는다
 */

const grantCalls: { promotionCode: string; amount: number }[] = [];
let grantImpl: () => Promise<{ key: string }> = async () => ({ key: 'k' });
let supportedImpl: () => boolean = () => true;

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

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const {
  DEFAULT_INCOME,
  PROMO_AMOUNT,
  PROMO_BASE,
  PROMO_CALL_UNTIL,
  PROMO_CODE,
  PROMO_SETTLE_MS,
  __resetPromo,
  markFor,
  notePromoIncomeSettled,
  shouldGrant,
} = await import('./promo');

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** 지급 판정까지 시간을 흘리고, 비동기 지급이 끝나기를 기다린다 */
async function settle() {
  await vi.advanceTimersByTimeAsync(PROMO_SETTLE_MS);
}

beforeEach(() => {
  vi.useFakeTimers();
  grantCalls.length = 0;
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
    income: 18_000_000,
    touchedIncome: true,
    mark: null,
    triedThisSession: false,
    now: Date.parse('2026-12-10T12:00:00+09:00'),
  } as const;

  it('직접 바꾼 자기 값이면 부른다', () => {
    expect(shouldGrant(base)).toBe(true);
  });

  it('기본값 그대로·0원·안 만졌으면 부르지 않는다', () => {
    expect(shouldGrant({ ...base, income: DEFAULT_INCOME })).toBe(false);
    expect(shouldGrant({ ...base, income: 0 })).toBe(false);
    expect(shouldGrant({ ...base, touchedIncome: false })).toBe(false);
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
  it('조작이 멈춘 뒤 한 번만, 코드·5원으로 부른다', async () => {
    // 슬라이더 드래그 — 짧은 간격으로 여러 번 바뀐다
    for (const v of [19_000_000, 18_500_000, 18_000_000]) {
      notePromoIncomeSettled(v);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(grantCalls).toHaveLength(0);
    await settle();
    expect(grantCalls).toEqual([{ promotionCode: PROMO_CODE, amount: PROMO_AMOUNT }]);
    expect(store.get(`eitc.promo.${PROMO_CODE}`)).toBe('granted');

    // 같은 세션에 다시 바꿔도 다시 부르지 않는다
    notePromoIncomeSettled(15_000_000);
    await settle();
    expect(grantCalls).toHaveLength(1);
  });

  it('받은 기기는 다음 세션에도 부르지 않는다', async () => {
    notePromoIncomeSettled(18_000_000);
    await settle();
    __resetPromo(); // 앱을 다시 연 것
    notePromoIncomeSettled(17_000_000);
    await settle();
    expect(grantCalls).toHaveLength(1);
  });

  it('시작 전(4109)에 써 본 사람은 기록이 안 남아 다음 세션에 받는다', async () => {
    grantImpl = async () => {
      throw Object.assign(new Error('프로모션이 실행중이 아니에요'), { code: '4109' });
    };
    notePromoIncomeSettled(18_000_000);
    await settle();
    expect(grantCalls).toHaveLength(1);
    expect(store.size).toBe(0);

    // 같은 세션에는 다시 부르지 않는다(분당 한도·헛호출 방지)
    notePromoIncomeSettled(17_000_000);
    await settle();
    expect(grantCalls).toHaveLength(1);

    // 프로모션이 시작된 뒤 다시 연 세션
    __resetPromo();
    grantImpl = async () => ({ key: 'k' });
    notePromoIncomeSettled(17_000_000);
    await settle();
    expect(grantCalls).toHaveLength(2);
    expect(store.get(`eitc.promo.${PROMO_CODE}`)).toBe('granted');
  });

  it('기본값으로만 만졌으면 부르지 않는다', async () => {
    notePromoIncomeSettled(DEFAULT_INCOME);
    await settle();
    expect(grantCalls).toHaveLength(0);
  });

  it('토스 밖·구버전이면 부르지 않고, 기록도 남기지 않는다', async () => {
    supportedImpl = () => false;
    notePromoIncomeSettled(18_000_000);
    await settle();
    expect(grantCalls).toHaveLength(0);
    expect(store.size).toBe(0);
  });

  it('isSupported 가 터져도 밖으로 새지 않는다', async () => {
    supportedImpl = () => {
      throw new Error('bridge');
    };
    notePromoIncomeSettled(18_000_000);
    await expect(settle()).resolves.toBeUndefined();
    expect(grantCalls).toHaveLength(0);
  });
});

describe('배선', () => {
  it('검수 번들은 실제 코드를 쓴다 — TEST_ 는 VITE_PROMO_TEST=1 빌드에서만', () => {
    expect(PROMO_CODE).toBe(PROMO_BASE);
    expect(PROMO_BASE.startsWith('TEST_')).toBe(false);
    expect(read('./promo.ts')).toMatch(/import\.meta\.env\.VITE_PROMO_TEST === '1' \? `TEST_\$\{PROMO_BASE\}` : PROMO_BASE/);
  });

  it('금액은 5원(콘솔 1회 최대·1인 하루 한도와 같다)', () => {
    expect(PROMO_AMOUNT).toBe(5);
  });

  it('App 의 기본 총급여와 같은 값을 기준으로 삼는다', () => {
    expect(read('./App.tsx')).toMatch(new RegExp(`income: ${DEFAULT_INCOME.toLocaleString('en-US').replace(/,/g, '_')}`));
  });

  it('총급여가 바뀔 때만, 전면·리뷰 호출 뒤에 붙는다 — 광고 호출의 자리와 순서는 그대로', () => {
    const app = read('./App.tsx');
    const ad = app.indexOf('bumpInterstitialSettled(3)');
    const review = app.indexOf('maybeAskReviewSettled()');
    const promo = app.indexOf('if (p.income !== undefined) notePromoIncomeSettled(next.income)');
    expect(ad).toBeGreaterThan(-1);
    expect(review).toBeGreaterThan(ad);
    expect(promo).toBeGreaterThan(review);
    // 전면은 여전히 두 곳(정착 3회·결과 복사)에서만
    expect(app.match(/bumpInterstitial(Settled)?\(/g)).toEqual(['bumpInterstitialSettled(', 'bumpInterstitial(']);
    // 지급 판정이 전면(900ms)·리뷰(1,000ms)보다 늦게 돈다
    expect(PROMO_SETTLE_MS).toBeGreaterThan(1_000);
  });

  it('기본 총급여 그대로면 «내 총급여로 바꿔 보세요»를 띄우고, 총급여를 만지면 내린다 — 보상 문구는 화면에 없다', () => {
    const app = read('./App.tsx');
    expect(app).toMatch(/input\.income === DEFAULT_INCOME && !incomeTouched && <p className="note">내 총급여로 바꿔 보세요<\/p>/);
    expect(app).toMatch(/if \(p\.income !== undefined\) setIncomeTouched\(true\)/);
  });

  it('지급 결과로 화면을 바꾸지 않는다 — 알림은 토스 토스트', () => {
    expect(read('./App.tsx')).not.toMatch(/await\s+notePromo|promoDone|setPromo/);
  });
});
