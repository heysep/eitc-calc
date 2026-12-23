import { useMemo, useState } from 'react';
import { BannerAd } from './ads/BannerAd';
import { AD_GROUP_ID } from './ads/config';
import { bumpInterstitial, bumpInterstitialSettled } from './ads/interstitial';
import { canShowRewarded, showRewarded } from './ads/rewarded';
import { Icon } from './components/icons';
import { copyText } from './share';
import { isNotifySupported, requestNotifyAgreement } from './notify';
import { maybeAskReviewSettled, noteRewardedClosed } from './review';
import { notePromoAgreement } from './promo';
import { nextSemiannual, notifyNote } from './core/notifyNote';
import { kdate, man, period, splitLabel, won } from './core/format';
import { HOUSEHOLD_HELP, HOUSEHOLD_LABEL, calc, type Input } from './core/calc';
import { EITC, PROPERTY_HALVE_FROM, PROPERTY_LIMIT, SCHEDULE, type Household } from './core/eitc';

const KEY = 'eitc.input.v1';

function load(): Input | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Input) : null;
  } catch {
    return null;
  }
}

function save(v: Input): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* 무시 */
  }
}

/** 로컬 자정 기준 D-day. toISOString()은 UTC로 밀려 하루 어긋난다. */
function dday(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

const HOUSEHOLDS: Household[] = ['single', 'singleEarner', 'dualEarner'];

export function App() {
  const saved = load();
  // 기본값을 채워 두어 열자마자 결과가 보인다
  const [input, setInput] = useState<Input>(
    saved ?? { household: 'singleEarner', income: 20_000_000, property: 100_000_000, children: 1 }
  );
  const [bonus, setBonus] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notifyHidden, setNotifyHidden] = useState(false);

  const patch = (p: Partial<Input>) => {
    const next = { ...input, ...p };
    setInput(next);
    save(next);
    /*
      전면광고 트리거. 2026-08-23 복구.

      경위: c4633a5(08-15 작성, 08-21 16:46 라이브)에서 이 호출을 걷어내고 전면을
      "결과 복사하기" 한 곳으로만 옮겼다. 결과 복사는 하루 6명이 누른다 —
      전면 요청이 199 → 6 건이 됐고, 체결률(0.52~0.63)은 그대로인 채 요청만 죽었다.
      전면이 이 앱 광고 수익의 80%(7일 44,557원 중 35,869원, eCPM 6만원대)라
      1인당 매출이 13.5원 → 3.2원으로 떨어졌다. 하루 약 4,300원 손실.

      되돌리는 대신 새 노출 지점을 찾는 안을 먼저 검토했으나, 이 앱은 결과가
      실시간 계산이라 "계산 완료" 전환 자체가 없어 도달량 있는 대안이 없었다.

      알려진 위험: 입력 중 자동 노출은 청년미래적금이 반려된 형태다(심사건 20260812-7).
      그 반려의 실제 원인은 "첫 렌더에서 카운트가 올라가 슬라이더를 한 번만 만져도
      몇 초 만에 광고가 떴다"는 것이므로, interstitial.ts 에 진입 후 8초 하한을
      두어 그 구간을 잘라냈다. 문턱 3회는 그대로다.
    */
    bumpInterstitialSettled(3);
    // 다시 찾아온 사람이 값을 만져 결과를 다시 본 순간에 리뷰를 한 번 청한다(세션 1회, 첫 방문 제외).
    // 같은 조작에서 전면이 뜨면 리뷰는 물러난다 — 조건은 review.ts.
    maybeAskReviewSettled();
  };

  const out = useMemo(() => calc(input), [input]);
  const table = EITC[input.household];

  // 신청 창구 중 아직 마감 전인 것들
  const upcoming = SCHEDULE.map((s) => ({ ...s, d: dday(s.applyTo) }))
    .filter((s) => s.d >= 0)
    .sort((a, b) => a.d - b.d);
  const next = upcoming[0];
  // 알림 카드는 반기신청만 약속한다 — 알림동의문(115356)의 범위가 반기신청이다.
  const nextHalf = nextSemiannual(SCHEDULE, new Date());

  const unlock = () => {
    if (bonus || loading) return;
    setLoading(true);
    showRewarded({
      onReward: () => setBonus(true),
      onClose: () => {
        setLoading(false);
        noteRewardedClosed();
      },
    });
  };

  return (
    <div className="app">
      <header className="hero">
        <h1 className="label">{next ? '근로장려금 신청' : '근로장려금 계산기'}</h1>
        {next && (
          <>
            <strong className="hero-dday">
              {dday(next.applyFrom) > 0 ? `${dday(next.applyFrom)}일 뒤 시작` : `마감까지 ${next.d}일`}
            </strong>
            <span className="hero-date">{period(next.applyFrom, next.applyTo)}</span>
            <span className="hero-meta">
              <span>{splitLabel(next.label)[0]},</span>
              <span>{splitLabel(next.label)[1]}</span>
            </span>
          </>
        )}
      </header>

      <section className="card">
        <div className="field">
          <h2 className="label">가구 유형</h2>
          <div className="chips">
            {HOUSEHOLDS.map((h) => (
              <button
                key={h}
                className={`chip${input.household === h ? ' on' : ''}`}
                onClick={() => patch({ household: h })}
                aria-pressed={input.household === h}
              >
                {HOUSEHOLD_LABEL[h]}
              </button>
            ))}
          </div>
          <p className="note">{HOUSEHOLD_HELP[input.household]}</p>
        </div>

        <div className="field">
          <label className="field">
            <span className="field-head">
              <span className="label">연간 총급여액등</span>
              <span className="note">상한 {man(table.incomeCap)}</span>
            </span>
            <span className="field-wrap">
              <input
                className="field-input"
                inputMode="numeric"
                placeholder="0"
                value={input.income === 0 ? '' : won(input.income)}
                onChange={(e) => patch({ income: Number(e.target.value.replace(/[^0-9]/g, '')) || 0 })}
                aria-label="총급여액등"
              />
              <span className="suffix">원</span>
            </span>
          </label>
          <input
            className="slider"
            type="range"
            min={0}
            max={table.incomeCap}
            step={100_000}
            value={Math.min(input.income, table.incomeCap)}
            onChange={(e) => patch({ income: Number(e.target.value) })}
            aria-label="총급여액등 조절"
          />
        </div>

        <label className="field">
          <span className="label">가구원 재산 합계</span>
          <span className="field-wrap">
            <input
              className="field-input"
              inputMode="numeric"
              placeholder="0"
              value={input.property === 0 ? '' : won(input.property)}
              onChange={(e) =>
                patch({ property: Number(e.target.value.replace(/[^0-9]/g, '')) || 0 })
              }
              aria-label="재산 합계"
            />
            <span className="suffix">원</span>
          </span>
        </label>

        {input.household !== 'single' && (
          <div className="field">
            <span className="label">부양자녀 수</span>
            <div className="chips">
              {[0, 1, 2, 3, 4].map((c) => (
                <button
                  key={c}
                  className={`chip${input.children === c ? ' on' : ''}`}
                  onClick={() => patch({ children: c })}
                  aria-pressed={input.children === c}
                >
                  {c}명
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {out.blockers.length > 0 ? (
        <section className="card result">
          <h2 className="result-no">근로장려금 대상이 아니에요</h2>
          <div className="reasons">
            {out.blockers.includes('income') && <p>총급여액등이 {man(table.incomeCap)} 이상이에요</p>}
            {out.blockers.includes('property') && <p>재산이 {man(PROPERTY_LIMIT)} 이상이에요</p>}
          </div>
        </section>
      ) : (
        <section className="card result">
          <h2 className="label">예상 수령액</h2>
          <strong className="result-big">
            {won(out.total)}
            <span>원</span>
          </strong>
          {out.halved && (
            <p className="result-halved">재산 {man(PROPERTY_HALVE_FROM)} 이상, 50%만 지급</p>
          )}
          <dl className="rows">
            {/* 자녀장려금이 없으면 근로장려금 = 예상 수령액이라 같은 숫자를 두 번 쓰지 않는다 */}
            {out.childCredit > 0 && (
              <>
                <div className="row">
                  <dt>근로장려금</dt>
                  <dd>{won(out.eitc)}원</dd>
                </div>
                <div className="row">
                  <dt>자녀장려금 {input.children}명</dt>
                  <dd>{won(out.childCredit)}원</dd>
                </div>
              </>
            )}
            <div className="row">
              <dt>
                소득 {won(out.bestFrom / 10_000)}만~{man(out.bestTo)}
              </dt>
              <dd>최대 {man(out.maxPayout)}</dd>
            </div>
          </dl>

          {/*
            결과를 본 뒤의 2차 행동. 이전에는 결과 아래에 리워드 CTA밖에 없어서
            사용자가 할 게 없었고, 전면광고를 걸 지점도 없었다.
            전면광고는 여기서만 뜬다 — 결과는 이미 위에 전부 표시된 뒤다.
          */}
          <button
            type="button"
            className="btn"
            onClick={() => {
              copyText(
                [
                  `예상 수령액 ${won(out.total)}원`,
                  `근로장려금 ${won(out.eitc)}원${out.childCredit > 0 ? ` · 자녀장려금 ${won(out.childCredit)}원` : ''}`,
                  `${HOUSEHOLD_LABEL[input.household]} 기준`,
                  // intoss:// 딥링크는 카톡 등에 붙여넣으면 탭이 되지 않는다.
                  // 붙여넣은 사람이 실제로 찾아올 수 있는 문구여야 유입으로 이어진다.
                  `토스에서 '근로장려금 계산기' 검색`,
                ].join('\n')
              );
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
              // 결과를 다 보고 복사까지 끝낸 직후 = 서브태스크 경계.
              // 이 앱에서 전면광고가 뜨는 유일한 지점이다(세션 1회).
              bumpInterstitial(1);
            }}
          >
            <Icon name={copied ? 'check' : 'copy'} size={18} />
            {copied ? '복사했어요' : '결과 복사하기'}
          </button>
        </section>
      )}

      {/*
        알림 제안. 진입 직후가 아니라 **결과를 본 직후**에, 인라인으로, 거절 버튼과 함께 띄운다.
        진입 직후 바텀시트는 심사 반려 사유이고, 알림 동의 요청도 거기에 포함된다.
      */}
      {/* 문구는 다음 반기신청 창구에서 만든다 — core/notifyNote.ts. 약속한 시각마다 콘솔 발송 예약이 필요하다(notify.ts). */}
      {!notifyHidden && isNotifySupported() && nextHalf && (
        <section className="card">
          <div>
            <h2 className="card-title">반기신청 때 알려드릴까요?</h2>
            <p className="note">{notifyNote(nextHalf, new Date())}</p>
          </div>
          <div className="notify-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() =>
                requestNotifyAgreement((result) => {
                  setNotifyHidden(true);
                  // 혜택탭 미션 「근로장려금 알림설정하기」 — 알림이 켜졌으면 5원, 받은 직후 리뷰 시트. 조건은 promo.ts
                  notePromoAgreement(result);
                })
              }
            >
              알림 받기
            </button>
            <button type="button" className="btn-ghost" onClick={() => setNotifyHidden(true)}>
              괜찮아요
            </button>
          </div>
        </section>
      )}

      {canShowRewarded() && !bonus && (
        <button className="bonus-cta" onClick={unlock} disabled={loading}>
          {loading ? '광고 확인 중' : '광고 보고 전체 일정 보기'}
        </button>
      )}
      {bonus && (
        <section className="card">
          <h2 className="card-title">전체 신청 일정</h2>
          <ul className="list">
            {SCHEDULE.map((s) => {
              const [name, sub] = splitLabel(s.label);
              return (
                <li key={s.kind} className="evt">
                  <h3 className="evt-title">{name}</h3>
                  <p className="note">{sub}</p>
                  <dl className="rows">
                    <div className="row">
                      <dt>신청</dt>
                      <dd>{period(s.applyFrom, s.applyTo)}</dd>
                    </div>
                    <div className="row">
                      <dt>지급</dt>
                      <dd>{/^\d{4}-/.test(s.payBy) ? `${kdate(s.payBy)}까지` : s.payBy}</dd>
                    </div>
                  </dl>
                  <p className="note">{s.note}</p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <footer className="foot">
        <p>2025년 귀속 국세청 산정식으로 낸 예상액이에요.</p>
        <p>금액과 자격은 홈택스에서 확인해 주세요.</p>
        <details>
          <summary>계산 기준</summary>
          <ul>
            <li>실제 금액은 시행령의 구간별 산정표에 따라 다를 수 있어요.</li>
            <li>소득과 재산은 국세청이 확인한 자료를 따라요.</li>
            <li>반기신청은 근로소득만 있을 때 할 수 있어요.</li>
            <li>상반기분은 연간 산정액의 35%를 먼저 지급해요.</li>
          </ul>
        </details>
      </footer>

      {/* 배너는 sticky라 마지막에 와야 화면 하단에 붙는다 */}
      <BannerAd adGroupId={AD_GROUP_ID} />
    </div>
  );
}
