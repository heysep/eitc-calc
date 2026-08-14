import { openURL } from '@apps-in-toss/web-framework';

/**
 * 결과를 본 사용자를 인접 앱으로 보낸다.
 *
 * 워크스페이스에 앱이 50개 있는데 서로 태우질 않고 있었다. 결과를 본 사용자는
 * 이미 "내 돈" 맥락에 있어서 인접 앱으로 넘어갈 확률이 높고, 자사 앱이라
 * 광고와 달리 심사에도 안전하다.
 *
 * 문구는 행동형으로 쓴다. appName은 슬롯 값이라 앱 제목과 다를 수 있고,
 * 딥링크는 appName 기준이다.
 */

export interface PromoItem {
  appName: string;
  label: string;
}

export function CrossPromo({ items }: { items: PromoItem[] }) {
  if (items.length === 0) return null;

  return (
    <section className="panel">
      <h2 className="panel-title">함께 확인해 보세요</h2>
      <ul className="promo">
        {items.map((it) => (
          <li key={it.appName}>
            <button
              type="button"
              className="promo-item"
              onClick={() => {
                try {
                  openURL(`intoss://${it.appName}`);
                } catch (error) {
                  console.error('앱 열기 실패', error);
                }
              }}
            >
              <span>{it.label}</span>
              <span className="promo-chev" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
