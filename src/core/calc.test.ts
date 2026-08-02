import { describe, expect, it } from 'vitest';
import { calc } from './calc';
import { EITC, PROPERTY_HALVE_FROM, PROPERTY_LIMIT } from './eitc';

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
