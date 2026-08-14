/**
 * 광고 그룹 ID.
 *
 * ⚠️ 기본값을 반드시 코드에 둔다. `.env` 주입에만 의존하면 안 된다.
 * `.env`는 .gitignore 대상이라 다른 머신에서 빌드하면 값이 비고,
 * 그러면 광고가 조용히 사라진다 — 이 워크스페이스의 앱 4개가 정확히 이 이유로
 * "광고를 붙였는데 노출 0"이었다. 이 앱은 로컬 체크아웃이 없는 상태에서
 * 다시 클론해 배포했기 때문에 그 사고가 날 뻔했다.
 *
 * 광고 그룹 ID는 번들에 그대로 실려 나가는 공개 식별자라 비밀이 아니다.
 * 환경변수는 덮어쓰기 용도로만 남긴다.
 *
 * 콘솔: 워크스페이스 61245 · miniAppId 59819 · appName eitc
 */

export const AD_GROUP_ID =
  (import.meta.env.VITE_AD_GROUP_ID as string | undefined) ||
  'ait.v2.live.99a0ad9284c84b79';

/**
 * 리워드 광고 그룹 ID.
 * 잠그는 대상은 **덤**이어야 한다. 기존/핵심 기능을 광고 뒤로 옮기지 않는다.
 */
export const REWARDED_AD_ID =
  (import.meta.env.VITE_REWARDED_AD_ID as string | undefined) ||
  'ait.v2.live.93cd8befe7844e4a';

/** 전면 광고 그룹 ID — 결과가 이미 보이는 상태의 명시적 전환에서만. */
export const FULLSCREEN_AD_ID =
  (import.meta.env.VITE_FULLSCREEN_AD_ID as string | undefined) ||
  'ait.v2.live.6af602ed764642e7';
