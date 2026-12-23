/**
 * 근로장려금(EITC)·자녀장려금 산정 데이터
 * 기준: 2025년 귀속 (2026년 정기신청) 산정표.
 *
 * ⚠️ 2026년 상반기분 반기신청(2026.9.1~9.15)은 "2026년 귀속" 소득에 대한 것이다.
 *    2025년 세법개정으로 2026년 귀속 기준금액·최대지급액이 바뀌었다는 자료는 확인되지 않았고,
 *    현재 공개 자료들도 2026년 기준으로 동일 수치(165/285/330만, 2,200/3,200/4,400만)를 안내한다.
 *    다만 "2026년 귀속에 동일 적용됨"을 국세청 1차 출처로 직접 확정하지는 못했다 → 확인 필요.
 *
 * 1차 출처
 * - 국세청 신청자격: https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=2452&cntntsId=7783
 * - 국세청 자녀장려금 소개: https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7782&mi=2451
 * - 국세청 심사 및 지급: https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=2453&cntntsId=7784
 * - 국세상담센터(산정/최소지급액): https://call.nts.go.kr/call/qna/selectQnaInfo.do?mi=13043&ctgId=CTG12129
 * - 국세상담센터(반기신청): https://call.nts.go.kr/call/qna/selectQnaInfo.do?ctgId=CTG12051&mi=13037
 * - 조세특례제한법 제100조의5(근로장려금의 산정): https://www.law.go.kr/LSW/lsLawLinkInfo.do?chrClsCd=010202&lsJoLnkSeq=1000662304
 *
 * ⚠️ 용어 주의 (계산기 구현 시 필수)
 * - "총소득기준금액"(incomeCap): 신청 자격 판정용. 부부합산 연간 총소득(근로+사업+기타+이자·배당·연금 등 전부).
 * - "총급여액등"(brackets의 입력값): 지급액 산정용. 근로소득 + 사업소득×업종별 조정률 + 종교인소득.
 *   두 값은 다르다. 사업소득자는 업종별 조정률을 곱해야 하며, 조정률 표는 이 파일에 없음 → 확인 필요.
 */

export type Household = 'single' | 'singleEarner' | 'dualEarner';

export interface Bracket {
  /** 이 구간의 총급여액등 상한 (원). 마지막 구간은 소득상한과 동일 */
  upTo: number;
  /** 계산식 종류 */
  kind: 'rising' | 'flat' | 'falling';
  /** rising/falling에서 쓰는 기울기(원/원), flat이면 무시 */
  rate?: number;
  /** 구간 시작 기준액 (falling에서 차감 기준) */
  base?: number;
  /** flat일 때 지급액 */
  amount?: number;
}

/**
 * 근로장려금 산정표 (2025년 귀속)
 * 점감구간 기울기 분모 = incomeCap − 평탄구간 종료액 (상한에서 지급액이 정확히 0이 되도록 설계됨)
 *  - 단독:   165만 / (2,200만 − 900만 = 1,300만)
 *  - 홑벌이: 285만 / (3,200만 − 1,400만 = 1,800만)
 *  - 맞벌이: 330만 / (4,400만 − 1,700만 = 2,700만)
 * 출처: 국세청 신청자격 페이지 + 국세상담센터 CTG12129(구간 경계), 조특법 §100조의5
 * 참고: 맞벌이 총소득기준금액은 2024년 귀속부터 3,800만 → 4,400만으로 완화됨.
 */
export const EITC: Record<Household, { incomeCap: number; maxPayout: number; brackets: Bracket[] }> = {
  single: {
    incomeCap: 22_000_000, // 단독가구 총소득기준금액 (국세청 신청자격)
    maxPayout: 1_650_000,
    brackets: [
      { upTo: 4_000_000, kind: 'rising', rate: 1_650_000 / 4_000_000 },
      { upTo: 9_000_000, kind: 'flat', amount: 1_650_000 },
      { upTo: 22_000_000, kind: 'falling', base: 9_000_000, rate: 1_650_000 / 13_000_000 },
    ],
  },
  singleEarner: {
    incomeCap: 32_000_000, // 홑벌이가구 총소득기준금액
    maxPayout: 2_850_000,
    brackets: [
      { upTo: 7_000_000, kind: 'rising', rate: 2_850_000 / 7_000_000 },
      { upTo: 14_000_000, kind: 'flat', amount: 2_850_000 },
      { upTo: 32_000_000, kind: 'falling', base: 14_000_000, rate: 2_850_000 / 18_000_000 },
    ],
  },
  dualEarner: {
    incomeCap: 44_000_000, // 맞벌이가구 총소득기준금액 (2024년 귀속부터 4,400만)
    maxPayout: 3_300_000,
    brackets: [
      { upTo: 8_000_000, kind: 'rising', rate: 3_300_000 / 8_000_000 },
      { upTo: 17_000_000, kind: 'flat', amount: 3_300_000 },
      { upTo: 44_000_000, kind: 'falling', base: 17_000_000, rate: 3_300_000 / 27_000_000 },
    ],
  },
};

/**
 * 재산요건: 가구원 전체 재산 합계 2.4억원 미만이어야 지급 (출처: 국세청 신청자격)
 * 판정 기준일은 "해당 귀속연도 6월 1일" (2025년 귀속 → 2025.6.1., 2026년 귀속 → 2026.6.1.)
 */
export const PROPERTY_LIMIT = 240_000_000;

/** 재산 합계 1.7억원 이상 2.4억원 미만이면 산정액의 50%만 지급 (출처: 국세청 심사·지급) */
export const PROPERTY_HALVE_FROM = 170_000_000;

/**
 * 근로장려금 최소 지급액 규정 (출처: 국세상담센터 CTG12129)
 * - 산정액 15,000원 미만: 지급하지 않음
 * - 점증구간에서 15,000원 이상 100,000원 미만: 100,000원으로 결정
 * - 점감구간에서 15,000원 이상 30,000원 미만: 30,000원으로 결정
 */
export const EITC_FLOOR = {
  noPayBelow: 15_000,
  risingMin: 100_000,
  fallingMin: 30_000,
} as const;

/**
 * 자녀장려금 (2025년 귀속, 2026년 정기신청). 2026-12-23 공식 원문과 대조.
 * - 소득 상한은 근로장려금과 따로다. 홑벌이·맞벌이 모두 부부합산 총소득 7,000만원 미만. 단독가구는 대상 아님.
 *   국세청 신청자격: https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=2452&cntntsId=7783
 * - 부양자녀 수 × 1명당 금액. 1명당 100만원에서 시작해 홑벌이 2,100만원, 맞벌이 2,500만원부터 줄어든다.
 *   홑벌이: 100만원 − (총급여액등 − 2,100만) × 50/4,900 · 맞벌이: 100만원 − (총급여액등 − 2,500만) × 50/4,500
 *   조세특례제한법 제100조의29: https://www.law.go.kr/LSW/lsLawLinkInfo.do?chrClsCd=010202&lsJoLnkSeq=1000662325
 * - 실제 금액은 시행령 [별표 11의2] 산정표가 정한다(개정 2024-02-29): 50만원 폭 구간의 시작 소득을 위 식에 넣고
 *   1,000원 단위로 올린 값. 그래서 가장 적은 금액이 506,000원이다. 4만원 미만은 표에 없고,
 *   맞벌이 600만원 미만은 「해당없음」이다. 표 100구간과의 대조는 calc.test.ts.
 *   별표 원문: https://www.law.go.kr/LSW/flDownload.do?flSeq=170103749
 * - 재산 1.7억원 이상 2.4억원 미만이면 50% (별표 11의2 비고, 국세청 심사·지급)
 * - 자녀세액공제와 겹치면 그만큼 뺀다. 신청은 정기신청(5월)이다 — 제100조의30:
 *   https://www.law.go.kr/LSW/lsLawLinkInfo.do?chrClsCd=010202&lsJoLnkSeq=1000662328
 */
export const CHILD_CREDIT = {
  incomeCap: 70_000_000,
  maxPerChild: 1_000_000,
  /** 소득 상한까지 줄어드는 폭 */
  fallsBy: 500_000,
  /** 산정표 구간 폭과 올림 단위 */
  binWidth: 500_000,
  roundUpTo: 1_000,
  /** startsAt: 산정표에 금액이 처음 나오는 소득, flatUntil: 최대액이 끝나는 소득 */
  singleEarner: { startsAt: 40_000, flatUntil: 21_000_000 },
  dualEarner: { startsAt: 6_000_000, flatUntil: 25_000_000 },
} as const;

/**
 * 신청 일정 (출처: 국세청 심사·지급, 국세상담센터 CTG12051)
 * - 반기신청은 신청자·배우자가 근로소득만 있는 경우에만 가능(사업소득 있으면 정기신청만).
 * - 상반기분은 근로장려금만 지급하고, 자녀장려금은 하반기분 정산 시 함께 지급.
 * - 상반기 신청 시 하반기도 신청한 것으로 본다.
 * - 상반기분은 연간 산정액의 35%를 먼저 지급, 하반기분에서 연간 산정액 − 기지급액으로 정산(환수 가능).
 */
export const SCHEDULE = [
  {
    kind: 'semiannual-h1' as const,
    label: '반기신청 상반기분 (2026년 1~6월 소득)',
    applyFrom: '2026-09-01',
    applyTo: '2026-09-15',
    payBy: '2026-12-30',
    note: '연간 산정액의 35% 선지급. 근로소득자만. 근로장려금만 지급.',
  },
  {
    kind: 'semiannual-h2' as const,
    label: '반기신청 하반기분 (2026년 7~12월 소득)',
    applyFrom: '2027-03-01',
    applyTo: '2027-03-15', // 법정 3.15. 휴일이면 다음 영업일로 연장
    payBy: '2027-06-30',
    note: '연간 산정액 − 상반기 기지급액으로 정산. 자녀장려금도 이때 지급.',
  },
  {
    kind: 'regular' as const,
    label: '정기신청 (2025년 귀속)',
    applyFrom: '2026-05-01',
    applyTo: '2026-05-31', // 법정 5.31. 휴일이면 다음 영업일로 연장(2026년은 6.1)
    payBy: '2026-09-30', // 법정 지급기한. 실무상 8월 말 지급되는 경우가 많음(확인 필요)
    note: '모든 소득유형 신청 가능.',
  },
  {
    // 2026-12-04 추가. 2027년 날짜는 법정 기간(5.1~5.31)이고 2027-05-31 은 월요일이라 연장되지 않는다.
    // 이게 없으면 3월 반기신청이 끝난 뒤 「다음 신청 기간」과 알림 카드가 통째로 사라진다.
    kind: 'regular-2027' as const,
    label: '정기신청 (2026년 귀속)',
    applyFrom: '2027-05-01',
    applyTo: '2027-05-31',
    payBy: '2027-09-30',
    note: '모든 소득유형 신청 가능. 반기신청을 했다면 따로 안 해도 돼요.',
  },
  {
    kind: 'late' as const,
    label: '기한 후 신청 (정기신청 기간 종료 후 6개월 이내)',
    applyFrom: '2026-06-01',
    applyTo: '2026-11-30',
    payBy: '신청일로부터 4개월 이내',
    // 신청 가능 기간(정기신청 종료 후 6개월)은 1차 출처 미확인 → 확인 필요. (화면에 그대로 나가던 메모를 주석으로 옮겼다)
    note: '산정액의 95%만 지급(5% 감액).',
  },
];

/**
 * 감액·충당 규정 (출처: 국세청 심사·지급)
 * - 기한 후 신청: 산정액의 95% 지급 (5% 감액)
 * - 재산 1.7억원 이상 2.4억원 미만: 산정액의 50% 지급
 * - 국세 체납액이 있으면 환급금액의 30%를 한도로 체납액에 충당
 * - 그 밖에 소득·재산 미신고 등에 따른 감액 사유가 있음 (세부 항목 확인 필요)
 */
export const REDUCTION = {
  lateFilingRate: 0.95,
  propertyHalveRate: 0.5,
  delinquencyOffsetCap: 0.3,
} as const;

/**
 * 가구 유형 판정 기준 (2025.12.31. 현재 기준. 반기신청은 직전 과세기간 종료일 기준)
 * 출처: 국세청 신청자격
 * - 단독가구:   배우자, 부양자녀(18세 미만), 70세 이상 직계존속이 모두 없는 가구
 * - 홑벌이가구: 배우자의 총급여액등이 300만원 미만이거나, 부양자녀 또는 70세 이상 직계존속이 있는 가구
 * - 맞벌이가구: 배우자의 총급여액등이 300만원 이상인 가구 (부부 각각 300만원 이상)
 * 부양자녀·직계존속은 연간 소득금액 100만원 이하 등 부양요건을 충족해야 함 (세부 요건 확인 필요)
 */
export const HOUSEHOLD_RULE = {
  spouseIncomeThreshold: 3_000_000,
  childAgeUnder: 18,
  ascendantAgeAtLeast: 70,
} as const;

/**
 * 구간 배열로 장려금 산정 (원 단위, 하한·감액 규정은 별도 적용)
 *
 * ⚠️ 이 함수는 조특법 §100조의5의 "연속 산정식"을 그대로 구현한 근사값이다.
 *    실제 결정액은 시행령 [별표11] 「근로장려금 산정표」의 계단식(구간별 고정금액) 표를 적용하므로,
 *    같은 소득이라도 표의 구간 폭만큼 국세청 계산기 결과와 차이가 날 수 있다.
 *    정확한 금액은 홈택스 계산기 안내를 병기할 것.
 */
export function calcFromBrackets(brackets: Bracket[], income: number): number {
  if (income <= 0) return 0;
  for (const b of brackets) {
    if (income < b.upTo) {
      if (b.kind === 'rising') return Math.floor(income * (b.rate ?? 0));
      if (b.kind === 'flat') return b.amount ?? 0;
      return Math.max(0, Math.floor((b.amount ?? brackets.find((x) => x.kind === 'flat')?.amount ?? 0) - (income - (b.base ?? 0)) * (b.rate ?? 0)));
    }
  }
  return 0;
}
