import { describe, expect, it } from 'vitest';
import { calc } from './calc';
import { CHILD_CREDIT_TABLE } from './childCreditTable';
import { CHILD_CREDIT, EITC, PROPERTY_HALVE_FROM, PROPERTY_LIMIT } from './eitc';

const base = { property: 100_000_000, children: 0 } as const;

describe('근로장려금 산정', () => {
  it('평탄구간에서는 최대액이 나온다', () => {
    // 홑벌이 평탄구간 700만~1,400만
    const r = calc({ ...base, household: 'singleEarner', income: 10_000_000 });
    expect(r.eitc).toBe(2_850_000);
  });

  it('점증구간은 소득에 비례한다', () => {
    // 홑벌이 점증구간 상한 700만의 절반 → 최대액의 절반
    const r = calc({ ...base, household: 'singleEarner', income: 3_500_000 });
    expect(r.eitc).toBe(1_425_000);
  });

  it('점감구간은 평탄구간 종료액부터 줄어든다', () => {
    // 285만 − (2,000만 − 1,400만) × (285만/1,800만) = 190만
    const r = calc({ ...base, household: 'singleEarner', income: 20_000_000 });
    expect(r.eitc).toBe(1_900_000);
  });

  it('소득상한에서는 0에 수렴한다', () => {
    for (const h of ['single', 'singleEarner', 'dualEarner'] as const) {
      const justUnder = EITC[h].incomeCap - 1;
      expect(calc({ ...base, household: h, income: justUnder }).eitc).toBeLessThan(30_001);
    }
  });

  it('소득이 상한 이상이면 대상이 아니다', () => {
    const r = calc({ ...base, household: 'single', income: EITC.single.incomeCap });
    expect(r.blockers).toContain('income');
    expect(r.total).toBe(0);
  });

  it('재산이 2.4억 이상이면 대상이 아니다', () => {
    const r = calc({
      household: 'singleEarner',
      income: 10_000_000,
      property: PROPERTY_LIMIT,
      children: 0,
    });
    expect(r.blockers).toContain('property');
    expect(r.total).toBe(0);
  });

  it('재산 1.7억 이상 2.4억 미만이면 절반만 지급한다', () => {
    const r = calc({
      household: 'singleEarner',
      income: 10_000_000,
      property: PROPERTY_HALVE_FROM,
      children: 1,
    });
    expect(r.halved).toBe(true);
    expect(r.eitc).toBe(Math.floor(2_850_000 * 0.5));
    expect(r.childCredit).toBe(500_000);
  });

  it('소득이 0이면 지급액도 0이다', () => {
    expect(calc({ ...base, household: 'single', income: 0 }).eitc).toBe(0);
  });

  it('가구유형별 최대액이 산정표와 일치한다', () => {
    expect(calc({ ...base, household: 'single', income: 5_000_000 }).eitc).toBe(1_650_000);
    expect(calc({ ...base, household: 'singleEarner', income: 10_000_000 }).eitc).toBe(2_850_000);
    expect(calc({ ...base, household: 'dualEarner', income: 12_000_000 }).eitc).toBe(3_300_000);
  });
});

describe('자녀장려금', () => {
  it('단독가구는 대상이 아니다', () => {
    expect(calc({ ...base, household: 'single', income: 10_000_000, children: 2 }).childCredit).toBe(0);
  });

  it('평탄구간에서는 1명당 100만원이다', () => {
    const r = calc({ ...base, household: 'singleEarner', income: 20_000_000, children: 2 });
    expect(r.childCredit).toBe(2_000_000);
  });

  it('소득상한 직전에도 1명당 최소 50만원은 보장한다', () => {
    const r = calc({ ...base, household: 'dualEarner', income: 43_000_000, children: 1 });
    expect(r.childCredit).toBeGreaterThanOrEqual(500_000);
  });

  it('자녀가 없으면 0이다', () => {
    expect(calc({ ...base, household: 'dualEarner', income: 10_000_000 }).childCredit).toBe(0);
  });
});

describe('자녀장려금은 근로장려금 소득 상한과 따로 판정한다', () => {
  const CAP = CHILD_CREDIT.incomeCap;

  // [가구, 근로장려금 상한, 상한 구간의 별표 금액]
  const caps = [
    ['singleEarner', EITC.singleEarner.incomeCap, 888_000],
    ['dualEarner', EITC.dualEarner.incomeCap, 789_000],
  ] as const;

  for (const [household, cap, perChild] of caps) {
    it(`${household}: 근로장려금 상한 바로 아래는 둘 다 나온다`, () => {
      const r = calc({ ...base, household, income: cap - 1, children: 1 });
      expect(r.blockers).toEqual([]);
      expect(r.childCredit).toBeGreaterThan(perChild);
      expect(r.total).toBe(r.eitc + r.childCredit);
    });

    it(`${household}: 근로장려금 상한과 바로 위는 자녀장려금만 나온다`, () => {
      for (const income of [cap, cap + 1]) {
        for (const children of [1, 2, 4]) {
          const r = calc({ ...base, household, income, children });
          expect(r.blockers).toEqual(['income']);
          expect(r.eitc).toBe(0);
          expect(r.childCredit).toBe(perChild * children);
          expect(r.total).toBe(perChild * children);
        }
      }
    });

    it(`${household}: 근로장려금 상한을 넘고 자녀가 없으면 0원이다`, () => {
      const r = calc({ ...base, household, income: cap, children: 0 });
      expect(r.childCredit).toBe(0);
      expect(r.total).toBe(0);
    });

    it(`${household}: 자녀장려금 상한 바로 아래까지 나오고 상한부터 0원이다`, () => {
      expect(calc({ ...base, household, income: CAP - 1, children: 2 }).total).toBe(506_000 * 2);
      expect(calc({ ...base, household, income: CAP, children: 2 }).total).toBe(0);
      expect(calc({ ...base, household, income: CAP + 1, children: 2 }).total).toBe(0);
    });

    it(`${household}: 자녀장려금만 나올 때도 재산 감액과 재산 상한이 걸린다`, () => {
      const at = (property: number) => calc({ household, income: cap, property, children: 2 }).childCredit;
      expect(at(PROPERTY_HALVE_FROM - 1)).toBe(perChild * 2);
      expect(at(PROPERTY_HALVE_FROM)).toBe(perChild);
      expect(at(PROPERTY_LIMIT - 1)).toBe(perChild);
      expect(at(PROPERTY_LIMIT)).toBe(0);
    });
  }

  it('단독가구는 소득·자녀 수와 상관없이 0원이다', () => {
    for (const income of [21_999_999, 22_000_000, 40_000_000, CAP]) {
      for (const children of [0, 1, 4]) {
        expect(calc({ ...base, household: 'single', income, children }).childCredit).toBe(0);
      }
    }
  });

  it('시행령 별표 11의2 산정표와 모든 구간이 같다', () => {
    expect(CHILD_CREDIT_TABLE).toHaveLength(100);
    for (const [from, to, singleEarner, dualEarner] of CHILD_CREDIT_TABLE) {
      for (const income of [from, Math.floor((from + to) / 2), to - 1]) {
        const one = (household: 'singleEarner' | 'dualEarner') =>
          calc({ ...base, household, income, children: 1 }).childCredit;
        expect([income, one('singleEarner'), one('dualEarner')]).toEqual([income, singleEarner, dualEarner]);
      }
    }
  });

  it('소득이 없거나 산정표 시작(4만원)보다 적으면 0원이다', () => {
    for (const income of [0, 39_999]) {
      expect(calc({ ...base, household: 'singleEarner', income, children: 1 }).childCredit).toBe(0);
      expect(calc({ ...base, household: 'dualEarner', income, children: 1 }).childCredit).toBe(0);
    }
  });
});
