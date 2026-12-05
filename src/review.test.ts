import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIN_MS_IN_SESSION } from './ads/interstitial';
import { REVIEW_AD_COOLDOWN_MS, canAskReview, canAskReviewAfterReward, latestAdGap } from './review';
import { nextSemiannual, notifyNote } from './core/notifyNote';
import { TEMPLATE_CODE } from './notify';
import { SCHEDULE } from './core/eitc';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const base = { visits: 2, askedThisSession: false, msSinceEntry: MIN_MS_IN_SESSION, msSinceAd: null };

describe('리뷰 요청 조건', () => {
  it('다시 온 사람이 진입 가드를 지나면 묻는다', () => {
    expect(canAskReview(base)).toBe(true);
  });

  it('첫 방문에는 묻지 않는다', () => {
    expect(canAskReview({ ...base, visits: 1 })).toBe(false);
  });

  it('진입 직후에는 묻지 않는다 — 리뷰 시트도 바텀시트다', () => {
    for (const ms of [0, 1_000, MIN_MS_IN_SESSION - 1]) {
      expect(canAskReview({ ...base, msSinceEntry: ms }), `진입 ${ms}ms`).toBe(false);
    }
  });

  it('같은 세션에 두 번 묻지 않는다', () => {
    expect(canAskReview({ ...base, askedThisSession: true })).toBe(false);
  });

  it('전면광고 직후에는 묻지 않고, 30초가 지나면 묻는다', () => {
    expect(canAskReview({ ...base, msSinceAd: 0 })).toBe(false);
    expect(canAskReview({ ...base, msSinceAd: REVIEW_AD_COOLDOWN_MS - 1 })).toBe(false);
    expect(canAskReview({ ...base, msSinceAd: REVIEW_AD_COOLDOWN_MS })).toBe(true);
  });
});

describe('보상 직후 리뷰 요청 조건', () => {
  const after = { askedThisSession: false, msSinceAd: null };

  it('첫 방문이어도, 진입 직후여도 묻는다 — 사용자가 버튼을 눌러 보상을 받은 직후다', () => {
    expect(canAskReviewAfterReward(after)).toBe(true);
    // 일반 조건으로는 첫 방문·진입 직후라 막혔을 상황
    expect(canAskReview({ ...after, visits: 1, msSinceEntry: 0 })).toBe(false);
  });

  it('같은 세션에 두 번 묻지 않는다', () => {
    expect(canAskReviewAfterReward({ ...after, askedThisSession: true })).toBe(false);
  });

  it('광고 직후 30초 안에는 묻지 않는다', () => {
    expect(canAskReviewAfterReward({ ...after, msSinceAd: REVIEW_AD_COOLDOWN_MS - 1 })).toBe(false);
    expect(canAskReviewAfterReward({ ...after, msSinceAd: REVIEW_AD_COOLDOWN_MS })).toBe(true);
  });
});

describe('리뷰 배선', () => {
  it('앱이 뜰 때 방문을 센다', () => {
    expect(read('./main.tsx')).toMatch(/recordVisit\(\)/);
  });

  it('리뷰 판정이 전면 판정보다 늦게 돈다 — 같은 조작에서 광고가 뜨면 리뷰가 물러나야 한다', () => {
    const app = read('./App.tsx');
    const ad = app.indexOf('bumpInterstitialSettled(3)');
    const review = app.indexOf('maybeAskReviewSettled()');
    expect(ad).toBeGreaterThan(-1);
    expect(review).toBeGreaterThan(ad);
    expect(read('./review.ts')).toMatch(/maybeAskReviewSettled\(delay = 1_000\)/);
    expect(read('./ads/interstitial.ts')).toMatch(/bumpInterstitialSettled\(threshold: number, delay = 900\)/);
  });

  it('보상형 광고도 «광고 직후»로 센다 — 더 최근 광고 기준', () => {
    expect(latestAdGap(null, null)).toBe(null);
    expect(latestAdGap(40_000, 2_000)).toBe(2_000);
    expect(latestAdGap(null, 2_000)).toBe(2_000);
  });

  it('보상형을 띄우는 곳마다 닫힘을 알린다', () => {
    const app = read('./App.tsx');
    const calls = app.match(/showRewarded\(/g)?.length ?? 0;
    const notes = app.match(/noteRewardedClosed\(\)/g)?.length ?? 0;
    expect(calls).toBeGreaterThan(0);
    expect(notes).toBe(calls);
  });

  it('부르고 잊는다 — 리뷰 결과로 화면을 바꾸거나 보상을 주지 않는다', () => {
    expect(read('./review.ts')).not.toMatch(/await\s+Review\.request/);
  });
});

describe('알림 카드 문구 — 알림동의문 115356(반기신청: 시작일·마감 사흘 전·마감 당일 09시) 범위 안에서만', () => {
  const h2 = SCHEDULE.find((s) => s.kind === 'semiannual-h2')!;

  it('지난 9월 반기신청을 약속하지 않는다 — 12월에는 3월 하반기분과 세 시점을 말한다', () => {
    const t = notifyNote(h2, new Date(2026, 11, 4));
    expect(t).toBe(
      '반기신청 하반기분 기간은 2027년 3월 1일부터 15일까지예요. 시작하는 날, 마감 사흘 전, 마감 당일 오전 9시에 토스 알림으로 알려드릴게요.'
    );
    expect(t).not.toMatch(/9월/);
  });

  it('기간 중에는 남은 두 시점만, 마감 사흘 전이 지나면 마감 당일만 말한다', () => {
    expect(notifyNote(h2, new Date(2027, 2, 5))).toBe(
      '지금 반기신청 하반기분 기간이에요(3월 15일 마감). 마감 사흘 전과 마감 당일 오전 9시에 토스 알림으로 알려드릴게요.'
    );
    expect(notifyNote(h2, new Date(2027, 2, 13))).toBe(
      '지금 반기신청 하반기분 기간이에요(3월 15일 마감). 마감 당일 오전 9시에 토스 알림으로 알려드릴게요.'
    );
  });

  it('정기신청은 동의 범위 밖이라 카드가 고르지 않는다', () => {
    expect(nextSemiannual(SCHEDULE, new Date(2026, 11, 4))?.kind).toBe('semiannual-h2');
    // 3월 반기신청이 끝나면 남은 건 5월 정기신청뿐 — 카드는 숨는다
    expect(nextSemiannual(SCHEDULE, new Date(2027, 2, 16))).toBe(null);
  });

  it('카드는 다음 반기신청이 있을 때만 뜬다', () => {
    const app = read('./App.tsx');
    expect(app).toMatch(/isNotifySupported\(\) && nextHalf &&/);
    expect(app).not.toMatch(/9월 1일부터 15일까지/);
  });
});

describe('알림 동의 코드', () => {
  it('콘솔이 붙이는 앱 접두어(eitc-)로 시작하고, 3월 발송 중 가장 늦은 건(마감 당일)을 가리킨다', () => {
    expect(TEMPLATE_CODE.startsWith('eitc-')).toBe(true);
    expect(TEMPLATE_CODE).toBe('eitc-h2-2027-close');
    // 카드가 약속하는 마지막 시점(마감 당일)과 같은 반기다
    const h2 = SCHEDULE.find((s) => s.kind === 'semiannual-h2')!;
    expect(h2.applyTo).toBe('2027-03-15');
  });
});

describe('신청 일정', () => {
  it('3월 반기신청이 끝나도 다음 창구(5월 정기신청)가 남아 있다', () => {
    const after = SCHEDULE.filter((s) => s.applyTo >= '2027-03-16');
    expect(after.map((s) => s.kind)).toContain('regular-2027');
  });

  it('kind 는 화면 목록의 key 라 겹치면 안 된다', () => {
    const kinds = SCHEDULE.map((s) => s.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
  });
});
