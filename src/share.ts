/**
 * 결과 복사. WebView에서 navigator.clipboard가 없는 경우가 잦아 execCommand로 폴백한다.
 *
 * 이 앱은 결과를 본 뒤 할 일이 리워드 CTA뿐이라 2차 행동이 없었다.
 * 복사는 그 자체로 재방문·공유 유입을 만들고, 전면광고를 걸 수 있는 지점이기도 하다.
 */
export function copyText(text: string): boolean {
  try {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
      return true;
    }
  } catch {
    /* fallthrough */
  }
  return legacyCopy(text);
}

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
