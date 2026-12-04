import { loadFullScreenAd, showFullScreenAd } from '@apps-in-toss/web-framework';
import { FULLSCREEN_AD_ID } from './config';

/**
 * 토스 전면(영상) 광고. 그룹 ID는 config.ts에서 가져온다.
 * ID 미발급/미지원/실패는 전부 흡수 — 광고 없이 그대로 진행한다.
 *
 * 빈도 정책: 사용자의 능동 액션 N회째에 1번, 세션당 최대 1회.
 * 진입 즉시 전면광고는 이탈·심사 리스크가 커서 쓰지 않는다.
 *
 * ⚠️ 여기서 `import.meta.env`를 직접 읽지 말 것. config.ts에는 하드코딩 기본값이
 * 있는데 이 모듈만 env를 직접 읽고 있었고, 저장소에 `.env`가 없어서 이 체크아웃에서
 * 재빌드하면 전면 광고가 조용히 죽는 상태였다. 전면이 이 앱 광고 수익의 70%다.
 */
const FS_AD_ID = FULLSCREEN_AD_ID;
const SESSION_CAP = 1;

/**
 * 진입 직후 노출을 막는 시간 안전판.
 *
 * 액션 문턱만으로는 "앱을 열자마자 슬라이더를 한 번 만지는" 사람을 못 막는다.
 * 같은 워크스페이스의 청년미래적금이 정확히 이 형태로 반려됐다
 * ("미니앱 접속 직후 바텀시트가 바로 노출돼요", 심사건 20260812-7) —
 * 첫 렌더에서 카운트가 올라가 몇 초 만에 광고가 떴다.
 *
 * 도구형 미니앱은 세션이 30초~2분이라 60초를 강제하면 전면이 거의 안 뜬다.
 * 도달 경로는 액션 문턱(threshold)이 정하고, 시간은 진입 직후만 잘라내는
 * 하한으로 짧게 둔다. 가구유형·자녀 수·소득을 세 번 바꾸는 데는 8초보다 오래 걸리므로
 * 실사용자의 노출은 줄지 않는다.
 */
export const MIN_MS_IN_SESSION = 8_000;

let sessionStartedAt = Date.now();
let shownCount = 0;
let actionCount = 0;
let shownAt: number | null = null;

/** 전면을 띄운 뒤 지난 시간. 이번 세션에 안 띄웠으면 null — 리뷰 요청이 광고 직후를 피하는 데 쓴다. */
export function msSinceInterstitial(): number | null {
  return shownAt === null ? null : Date.now() - shownAt;
}

function play(): void {
  if (!FS_AD_ID) return;
  try {
    loadFullScreenAd({
      options: { adGroupId: FS_AD_ID },
      onEvent: (e) => {
        if (e.type === 'loaded') {
          try {
            showFullScreenAd({
              options: { adGroupId: FS_AD_ID },
              onEvent: () => {},
              onError: (err) => console.error(err),
            });
          } catch (err) {
            console.error(err);
          }
        }
      },
      onError: (err) => console.error(err),
    });
  } catch (err) {
    console.error(err);
  }
}

/**
 * 능동 액션마다 호출 — threshold회째부터 전면광고 1번(세션 캡 적용).
 *
 * 정확일치(!==)였을 때는 한 상호작용이 bump를 두 번 불러 카운터가 threshold를
 * 건너뛰면 그 세션은 전면광고를 영영 못 띄웠다. 노출 빈도는 그대로 두고
 * 건너뜀만 막는다.
 */
export function bumpInterstitial(threshold: number): void {
  actionCount++;
  if (shownCount >= SESSION_CAP || actionCount < threshold) return;
  // 진입 직후 구간에 걸린 액션은 버리지 않고 미룬다 — 카운트는 남고 노출만 다음 액션으로.
  if (Date.now() - sessionStartedAt < MIN_MS_IN_SESSION) return;
  shownCount++;
  shownAt = Date.now();
  play();
}

/**
 * 조작이 끝난 뒤에만 1회로 세는 bump.
 *
 * 왜 필요한가: 입력 변경을 그대로 세면 슬라이더 드래그 한 번이 onChange를 수십 번
 * 호출해 카운터가 순식간에 문턱을 넘고, **드래그 도중에 전면광고가 튀어나온다.**
 * 사용자에게는 오작동으로 보이고, 콘솔 기준으로는 어뷰징(지면·앱 노출 제한) 판정을
 * 받을 수 있는 형태다.
 *
 * 마지막 호출로부터 delay 동안 조용하면 그때 한 번만 bump한다.
 * 드래그 한 번 = 1회, 숫자 입력 한 번 = 1회로 수렴한다.
 */
let settleTimer: ReturnType<typeof setTimeout> | undefined;
export function bumpInterstitialSettled(threshold: number, delay = 900): void {
  if (settleTimer !== undefined) clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    settleTimer = undefined;
    bumpInterstitial(threshold);
  }, delay);
}

/** 테스트용 — 모듈 카운터를 초기 상태로 되돌린다. */
export function __resetInterstitial(): void {
  sessionStartedAt = Date.now();
  shownCount = 0;
  actionCount = 0;
  shownAt = null;
  if (settleTimer !== undefined) clearTimeout(settleTimer);
  settleTimer = undefined;
}
