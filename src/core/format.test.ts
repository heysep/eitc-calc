import { describe, expect, it } from 'vitest';
import { SCHEDULE } from './eitc';
import { amount, kdate, man, period, splitLabel } from './format';

describe('화면 글자', () => {
  it('1억이 넘으면 억을 쓴다', () => {
    expect(man(2_850_000)).toBe('285만원');
    expect(man(32_000_000)).toBe('3,200만원');
    expect(man(170_000_000)).toBe('1억 7,000만원');
    expect(man(240_000_000)).toBe('2억 4,000만원');
    expect(man(200_000_000)).toBe('2억원');
  });

  it('문장 속 값은 넣은 금액을 반올림하지 않는다', () => {
    expect(amount(20_000_000)).toBe('2,000만원');
    expect(amount(12_345_678)).toBe('12,345,678원');
    expect(amount(9_999)).toBe('9,999원');
    expect(amount(0)).toBe('0원');
    expect(amount(999_990_000_000)).toBe('9,999억 9,000만원');
  });

  it('신청 기간은 겹치는 해와 달을 한 번만 쓴다', () => {
    expect(period('2027-03-01', '2027-03-15')).toBe('2027년 3월 1일~15일');
    expect(period('2026-06-01', '2026-11-30')).toBe('2026년 6월 1일~11월 30일');
    expect(period('2026-12-01', '2027-01-31')).toBe('2026년 12월 1일~2027년 1월 31일');
    expect(kdate('2027-06-30')).toBe('2027년 6월 30일');
  });

  it('일정 이름은 괄호 안팎으로 나뉘고, 글자를 잃지 않는다', () => {
    for (const s of SCHEDULE) {
      const [name, sub] = splitLabel(s.label);
      expect(`${name} (${sub})`).toBe(s.label);
    }
  });

  it('일정 설명에 «확인 필요» 같은 작업 메모가 없다', () => {
    for (const s of SCHEDULE) expect(s.note).not.toMatch(/확인 필요|미확인|→/);
  });
});
