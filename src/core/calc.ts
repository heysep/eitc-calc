import {
  CHILD_CREDIT,
  EITC,
  EITC_FLOOR,
  PROPERTY_HALVE_FROM,
  PROPERTY_LIMIT,
  REDUCTION,
  calcFromBrackets,
  type Household,
} from './eitc';

export interface Input {
  household: Household;
  /** 총급여액등 (원) */
  income: number;
  /** 가구원 재산 합계 (원) */
  property: number;
  /** 부양자녀 수 */
  children: number;
}

export type Blocker = 'income' | 'property';

export interface Output {
  /** 근로장려금을 못 받는 사유. 비어 있으면 대상이다. 자녀장려금은 childCredit 으로 따로 본다 */
  blockers: Blocker[];
  /** 근로장려금 (하한·재산감액 반영) */
  eitc: number;
  /** 자녀장려금 (재산감액 반영) */
  childCredit: number;
  total: number;
  /** 재산 때문에 절반만 나오는 상태인지 */
  halved: boolean;
  /** 소득이 얼마일 때 최대인지 — 안내용 */
  bestFrom: number;
  bestTo: number;
  maxPayout: number;
}

/**
 * 최소지급액 규칙.
 * 15,000원 미만은 미지급. 점증구간이면 10만원, 점감구간이면 3만원으로 올려 결정한다.
 */
function applyFloor(amount: number, income: number, household: Household): number {
  if (amount <= 0) return 0;
  if (amount >= EITC_FLOOR.risingMin) return amount;

  const { brackets } = EITC[household];
  const flat = brackets.find((b) => b.kind === 'flat');
  const rising = income < (flat?.upTo ?? 0) && income <= (brackets[0]?.upTo ?? 0);

  if (amount < EITC_FLOOR.noPayBelow) return 0;
  return rising ? EITC_FLOOR.risingMin : Math.max(amount, EITC_FLOOR.fallingMin);
}

/** 자녀장려금 — 홑벌이·맞벌이만 대상이고 부양자녀 1명당 산정한다. 시행령 별표 11의2 산정표와 같은 값이다. */
function calcChild(household: Household, income: number, children: number): number {
  if (children <= 0 || household === 'single') return 0;
  const { incomeCap, maxPerChild, fallsBy, binWidth, roundUpTo } = CHILD_CREDIT;
  const { startsAt, flatUntil } = CHILD_CREDIT[household];
  if (income < startsAt || income >= incomeCap) return 0;

  const binStart = Math.floor(income / binWidth) * binWidth;
  const over = Math.max(0, binStart - flatUntil);
  // 줄어드는 금액을 1,000원 단위로 내리면 남는 금액은 1,000원 단위로 올라간다
  const cut = Math.floor((over * (fallsBy / roundUpTo)) / (incomeCap - flatUntil)) * roundUpTo;
  return (maxPerChild - cut) * children;
}

export function calc(input: Input): Output {
  const { household, income, property, children } = input;
  const table = EITC[household];
  const flat = table.brackets.find((b) => b.kind === 'flat');
  const rising = table.brackets[0];

  const blockers: Blocker[] = [];
  if (income >= table.incomeCap) blockers.push('income');
  if (property >= PROPERTY_LIMIT) blockers.push('property');

  const halved = property >= PROPERTY_HALVE_FROM && property < PROPERTY_LIMIT;

  let eitcAmount = 0;
  let childAmount = 0;
  if (blockers.length === 0) {
    eitcAmount = applyFloor(calcFromBrackets(table.brackets, income), income, household);
  }
  // 자녀장려금은 소득 상한(7,000만원)이 따로라 근로장려금 소득 상한을 넘어도 나온다. 재산 요건은 같다.
  if (property < PROPERTY_LIMIT) {
    childAmount = calcChild(household, income, children);
  }
  if (halved) {
    eitcAmount = Math.floor(eitcAmount * REDUCTION.propertyHalveRate);
    childAmount = Math.floor(childAmount * REDUCTION.propertyHalveRate);
  }

  return {
    blockers,
    eitc: eitcAmount,
    childCredit: childAmount,
    total: eitcAmount + childAmount,
    halved,
    bestFrom: rising?.upTo ?? 0,
    bestTo: flat?.upTo ?? 0,
    maxPayout: table.maxPayout,
  };
}

export const HOUSEHOLD_LABEL: Record<Household, string> = {
  single: '단독가구',
  singleEarner: '홑벌이가구',
  dualEarner: '맞벌이가구',
};

export const HOUSEHOLD_HELP: Record<Household, string> = {
  single: '배우자, 18세 미만 부양자녀, 70세 이상 직계존속이 모두 없어요.',
  singleEarner: '배우자의 총급여액등이 300만원 미만이거나, 부양자녀나 70세 이상 직계존속이 있어요.',
  dualEarner: '배우자의 총급여액등이 300만원 이상이에요.',
};
