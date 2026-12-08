import { Review } from '@apps-in-toss/web-framework';

const REVIEW_KEY = 'eitc-calc.review.lastPromptAt.v1';
const COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
let promptedThisSession = false;
let pendingTimer: number | null = null;

/**
 * 서브태스크 완료 직후(결과 복사 완료 또는 보상형 리포트 열람 완료)에만
 * 토스 인앱 리뷰를 요청한다. (30일 쿨다운 + 세션 1회 상한)
 */
export async function requestReviewOnMilestone(): Promise<boolean> {
  if (promptedThisSession) return false;
  try {
    if (!Review.request.isSupported()) return false;
  } catch {
    return false;
  }
  try {
    const raw = localStorage.getItem(REVIEW_KEY);
    if (raw && Date.now() - Number(raw) < COOLDOWN_MS) return false;
  } catch {
    // ignore
  }
  promptedThisSession = true;
  try {
    await Review.request();
    try {
      localStorage.setItem(REVIEW_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    return true;
  } catch {
    return false;
  }
}

export function scheduleReviewOnMilestone(delayMs = 1500): void {
  if (typeof window === 'undefined' || promptedThisSession) return;
  if (pendingTimer !== null) window.clearTimeout(pendingTimer);
  pendingTimer = window.setTimeout(() => {
    pendingTimer = null;
    void requestReviewOnMilestone();
  }, delayMs);
}
