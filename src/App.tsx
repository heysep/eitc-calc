import { useMemo, useState } from 'react';
import { BannerAd } from './ads/BannerAd';
import { AD_GROUP_ID } from './ads/config';
import { bumpInterstitial, bumpInterstitialSettled } from './ads/interstitial';
import { canShowRewarded, showRewarded } from './ads/rewarded';
import { CrossPromo } from './components/CrossPromo';
import { Icon } from './components/icons';
import { copyText } from './share';
import { isNotifySupported, requestNotifyAgreement } from './notify';
import { maybeAskReviewSettled, noteRewardedClosed } from './review';
import { notePromoAgreement } from './promo';
import { nextSemiannual, notifyNote } from './core/notifyNote';
import { HOUSEHOLD_HELP, HOUSEHOLD_LABEL, calc, type Input } from './core/calc';
import { CHILD_CREDIT, EITC, PROPERTY_HALVE_FROM, PROPERTY_LIMIT, SCHEDULE, type Household } from './core/eitc';

const KEY = 'eitc.input.v1';
const won = (n: number) => n.toLocaleString('ko-KR');
/** 만원 단위로 짧게 — 22,000,000 → 2,200만원 */
const man = (n: number) => `${won(Math.round(n / 10_000))}만원`;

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
  // 근로장려금 소득 상한을 넘어도 자녀장려금은 7,000만원 미만까지 받는다
  const childOnly = out.blockers.includes('income') && out.childCredit > 0;
  // 자녀장려금만 받으면 반기신청이 아니라 정기신청이다(조특법 제100조의30)
  const next = childOnly ? upcoming.find((s) => s.kind.startsWith('regular')) : upcoming[0];
  const incomeMax = input.household !== 'single' && input.children > 0 ? CHILD_CREDIT.incomeCap : table.incomeCap;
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
      <header>
        <h1 className="hdr-title">근로장려금 계산기</h1>
        <p className="hdr-sub">가구 유형과 소득만 넣으면 예상 수령액을 알려드려요.</p>
      </header>

      {next && (
        <section className="hero">
          <span className="hero-cap">다음 신청 기간</span>
          <span className="hero-title">{next.label}</span>
          <span className="hero-dday">
            {dday(next.applyFrom) > 0 ? `${dday(next.applyFrom)}일 뒤 시작` : `마감까지 ${next.d}일`}
          </span>
          <span className="hero-meta">
            {next.applyFrom.replace(/-/g, '.')} ~ {next.applyTo.replace(/-/g, '.')}
          </span>
        </section>
      )}

      <section className="panel">
        <h2 className="panel-title">가구 유형</h2>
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
        <p className="disclaimer">
          소득 상한 {man(table.incomeCap)} 미만 · 최대 {man(table.maxPayout)}
        </p>
      </section>

      <section className="panel">
        <label className="field">
          <span className="field-label">총급여액등 (연간)</span>
          <span className="field-wrap">
            <input
              className="field-input"
              inputMode="numeric"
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
          max={incomeMax}
          step={100_000}
          value={Math.min(input.income, incomeMax)}
          onChange={(e) => patch({ income: Number(e.target.value) })}
          aria-label="총급여액등 조절"
        />

        <label className="field">
          <span className="field-label">가구원 재산 합계</span>
          <span className="field-wrap">
            <input
              className="field-input"
              inputMode="numeric"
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
            <span className="field-label">부양자녀 수</span>
            <div className="chips">
              {[0, 1, 2, 3, 4].map((c) => (
                <button
                  key={c}
                  className={`chip${input.children === c ? ' on' : ''}`}
                  onClick={() => patch({ children: c })}
                >
                  {c}명
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {out.blockers.length > 0 && !childOnly ? (
        <section className="panel warn">
          <h2 className="panel-title">지금 조건으로는 대상이 아니에요</h2>
          {out.blockers.includes('income') && (
            <p className="note">
              총급여액등이 {HOUSEHOLD_LABEL[input.household]} 상한인 {man(table.incomeCap)}{' '}
              이상이에요.
            </p>
          )}
          {out.blockers.includes('property') && (
            <p className="note">
              가구원 재산 합계가 {man(PROPERTY_LIMIT)} 이상이면 지급되지 않아요.
            </p>
          )}
        </section>
      ) : (
        <section className="panel">
          <div className="result">
            <span className="result-title">예상 수령액</span>
            <span className="result-big">{won(out.total)}원</span>
            <div className="result-rows">
              <div className="result-row">
                <span>근로장려금</span>
                <span>{childOnly ? '소득 상한을 넘어요' : `${won(out.eitc)}원`}</span>
              </div>
              {out.childCredit > 0 && (
                <div className="result-row">
                  <span>자녀장려금 {input.children}명</span>
                  <span>{won(out.childCredit)}원</span>
                </div>
              )}
            </div>
          </div>
          {out.halved && (
            <p className="note" style={{ color: 'var(--danger)' }}>
              재산이 {man(PROPERTY_HALVE_FROM)} 이상 {man(PROPERTY_LIMIT)} 미만이라 산정액의
              50%만 지급돼요.
            </p>
          )}
          {!childOnly && (
            <p className="note">
              총급여액등이 {man(out.bestFrom)}~{man(out.bestTo)}일 때 최대 {man(out.maxPayout)}을
              받아요. 그보다 적어도, 많아도 금액이 줄어듭니다.
            </p>
          )}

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
        <section className="panel">
          <h2 className="panel-title">신청 기간에 알려드릴까요?</h2>
          <p className="note">{notifyNote(nextHalf, new Date())}</p>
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
          {loading ? '광고 확인 중' : '광고 보고 신청 창구 전체 일정 보기'}
        </button>
      )}
      {bonus && (
        <section className="panel">
          <h2 className="panel-title">신청 창구 전체</h2>
          <ul className="list">
            {SCHEDULE.map((s) => (
              <li key={s.kind} className="evt">
                <div className="evt-head">
                  <span className="evt-title">{s.label}</span>
                </div>
                <span className="evt-date">
                  {s.applyFrom.replace(/-/g, '.')} ~ {s.applyTo.replace(/-/g, '.')} · 지급 {s.payBy}
                </span>
                <p className="evt-what">{s.note}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <CrossPromo
        items={[
          { appName: 'mynetpay', label: '내 연봉 실수령액 확인하기' },
          { appName: 'jeokgeummate', label: '적금 만기에 얼마 받는지 보기' },
          { appName: 'taxcalendar', label: '다가오는 세금 납부일 보기' },
          { appName: 'dividendcalendar', label: '배당금 입금일 확인하기' },
        ]}
      />

      <p className="disclaimer">
        국세청이 공개한 산정식으로 계산한 <b>예상액</b>이에요. 실제 결정액은 시행령 별표의
        구간별 산정표를 적용해 이 값과 다를 수 있고, 소득·재산 자료도 국세청 확인 기준을
        따릅니다. 반기신청은 근로소득만 있는 경우에만 가능하고, 상반기분은 연간 산정액의
        35%가 먼저 지급돼요. 정확한 금액과 자격은 홈택스에서 확인해 주세요.
      </p>

      {/* 배너는 sticky라 마지막에 와야 화면 하단에 붙는다 */}
      <BannerAd adGroupId={AD_GROUP_ID} />
    </div>
  );
}
