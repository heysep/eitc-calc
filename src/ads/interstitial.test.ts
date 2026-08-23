import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetInterstitial, bumpInterstitialSettled } from './interstitial';

/**
 * play()는 광고 ID가 없으면 즉시 return하므로 실제 SDK 호출은 일어나지 않는다.
 * 여기서 지키려는 것은 둘이다 —
 * 1. **카운트가 언제 올라가는가**: 슬라이더 드래그가 문턱을 순식간에 넘겨
 *    드래그 도중 광고가 뜨는 사고를 막는다.
 * 2. **진입 직후 8초 하한**: 앱을 열자마자 값을 몇 번 만져도 광고가 뜨지 않는다.
 *    청년미래적금이 이 형태로 반려됐다(심사건 20260812-7).
 */

let bumps = 0;
vi.mock('@apps-in-toss/web-framework', () => ({
  loadFullScreenAd: () => {
    bumps++;
  },
  showFullScreenAd: () => {},
}));

beforeEach(() => {
  vi.useFakeTimers();
  bumps = 0;
  __resetInterstitial();
});
afterEach(() => {
  vi.useRealTimers();
});

/**
 * interstitial.ts 의 MIN_MS_IN_SESSION 과 같은 값.
 * 저기를 바꾸면 여기도 바꿔야 한다 — 상수를 export 하지 않는 이유는
 * 이 값이 광고 모듈 내부 정책이지 호출부가 알 필요가 있는 값이 아니어서다.
 */
const MIN_MS_IN_SESSION = 8_000;

/** 진입 직후 가드를 넘긴 상태로 만든다. */
function pastEntryGuard() {
  vi.advanceTimersByTime(MIN_MS_IN_SESSION);
}

describe('진입 직후 가드', () => {
  it('8초 안에는 문턱을 넘겨도 뜨지 않는다', () => {
    // 문턱(3회)을 채우되 8초 안에 끝낸다 — 3 × 1초 = 3초
    for (let i = 0; i < 3; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(1000);
    }
    expect(bumps).toBe(0);
  });

  it('8초가 지난 뒤의 액션에서는 뜬다', () => {
    for (let i = 0; i < 3; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(1000);
    }
    expect(bumps).toBe(0); // 아직 가드 안

    pastEntryGuard();
    // 가드에 걸린 액션은 카운트가 남아 있으므로 다음 액션 한 번이면 바로 뜬다
    bumpInterstitialSettled(3);
    vi.advanceTimersByTime(1000);
    expect(bumps).toBe(1);
  });
});

describe('조작이 끝난 뒤에만 센다', () => {
  it('드래그처럼 연속 호출되면 전부 합쳐 1회로 센다', () => {
    pastEntryGuard();
    for (let i = 0; i < 50; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(16); // 60fps 드래그
    }
    vi.advanceTimersByTime(900);
    // 50번 호출했지만 정착은 한 번 — 문턱 3에 못 미쳐 광고는 뜨지 않는다
    expect(bumps).toBe(0);
  });

  it('떨어진 조작 세 번이면 문턱에 닿는다', () => {
    pastEntryGuard();
    for (let i = 0; i < 3; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(1000);
    }
    expect(bumps).toBe(1);
  });

  it('문턱을 넘어도 세션당 한 번을 넘지 않는다', () => {
    pastEntryGuard();
    for (let i = 0; i < 10; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(1000);
    }
    expect(bumps).toBe(1);
  });

  it('조작 도중에는 절대 뜨지 않는다 — 멈춘 뒤에만 뜬다', () => {
    pastEntryGuard();
    // 정착 두 번으로 카운트를 2까지 올려 둔다
    for (let i = 0; i < 2; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(1000);
    }
    // 세 번째 조작을 '진행 중'으로 두면 아직 뜨면 안 된다
    bumpInterstitialSettled(3);
    vi.advanceTimersByTime(500);
    expect(bumps).toBe(0);
    // 손을 뗀 뒤에 뜬다
    vi.advanceTimersByTime(500);
    expect(bumps).toBe(1);
  });
});
