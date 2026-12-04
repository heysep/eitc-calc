import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIN_MS_IN_SESSION } from './ads/interstitial';
import { REVIEW_AD_COOLDOWN_MS, canAskReview, latestAdGap } from './review';
import { notifyNote } from './core/notifyNote';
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

describe('알림 카드 문구', () => {
  const h2 = SCHEDULE.find((s) => s.kind === 'semiannual-h2')!;
  const reg = SCHEDULE.find((s) => s.kind === 'regular-2027')!;

  it('지난 9월 반기신청을 약속하지 않는다 — 12월에는 3월 하반기분을 말한다', () => {
    const t = notifyNote(h2, new Date(2026, 11, 4));
    expect(t).toBe(
      '반기신청 하반기분 기간은 2027년 3월 1일부터 15일까지예요. 시작하는 날과 마감 사흘 전에 토스 알림으로 알려드릴게요.'
    );
    expect(t).not.toMatch(/9월/);
  });

  it('기간 중에는 마감만 말한다', () => {
    expect(notifyNote(h2, new Date(2027, 2, 5))).toBe(
      '지금 반기신청 하반기분 기간이에요. 3월 15일 마감 사흘 전에 토스 알림으로 알려드릴게요.'
    );
  });

  it('같은 해면 연도를 빼고, 정기신청도 같은 모양으로 나온다', () => {
    expect(notifyNote(reg, new Date(2027, 3, 1))).toBe(
      '정기신청 기간은 5월 1일부터 31일까지예요. 시작하는 날과 마감 사흘 전에 토스 알림으로 알려드릴게요.'
    );
  });

  it('카드는 다음 창구가 있을 때만 뜬다 — 문구가 SCHEDULE 에서 나온다', () => {
    const app = read('./App.tsx');
    expect(app).toMatch(/isNotifySupported\(\) && next &&/);
    expect(app).not.toMatch(/9월 1일부터 15일까지/);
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
