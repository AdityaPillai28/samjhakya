import { describe, expect, it } from 'vitest';
import { parseOrder } from './parse';
import { fill, nextTurn, yesNo } from './voiceOrder';

const o = (l: string) => parseOrder(l, 'o1', 'voice');

describe('ordering by voice', () => {
  it('asks for each gap, one at a time, and reads the whole order back', () => {
    let x = o('Clopidogrel');
    const script: [string, string][] = [['no_strength', 'seventy five'], ['no_time', 'after breakfast'], ['no_duration', 'one year']];
    for (const [need, reply] of script) {
      const t = nextTurn(x);
      expect(t.need).toBe(need);
      x = fill(x, t.need as never, reply)!;
      expect(x, reply).not.toBeNull();
    }
    expect(nextTurn(x)).toEqual({ need: 'confirm', say: 'Clopidogrel 75 milligrams: one tablet in the morning after breakfast, for 12 months. Correct?' });
  });

  it('a stop order is read back as a stop', () => expect(nextTurn(o('stop clopidogrel due to bleeding')).say).toBe('Stop Clopidogrel. The family will be told not to give it. Correct?'));

  it('a misheard name is asked, never assumed', () => {
    const x = o('Metaprolol 25 mg BD for 1 month');
    expect(nextTurn(x).say).toMatch(/I heard metaprolol. Did you mean Metoprolol/);
    expect(fill(x, 'confirm_name', 'metoprolol')!.drug).toBe('metoprolol');
    expect(fill(x, 'confirm_name', 'kuch aur')).toBeNull();
    expect(fill(x, 'confirm_name', 'no')).toBeNull();
  });

  it('an answer that does not fit the question changes nothing', () => {
    const x = o('Clopidogrel 75 mg');
    for (const bad of ['', 'hmm', 'whenever he likes', 'stop it', 'in the evening', 'twice in the morning']) expect(fill(x, 'no_time', bad), bad).toBeNull();
    expect(fill(x, 'no_duration', 'some time')).toBeNull();
  });

  it('Hindi answers work', () => {
    const x = o('Metoprolol 25 mg');
    expect(fill(x, 'no_time', 'subah aur raat')!.slots).toEqual(['morning', 'night']);
    expect(fill(x, 'no_duration', 'do mahine')!.duration).toEqual({ n: 2, unit: 'month' });
    expect(fill(o('Follow up opd'), 'no_visit_day', 'seven')!.visit_days).toBe(7);
  });

  it('"no" always beats "yes"', () => {
    expect(yesNo('haan')).toBe('yes');
    expect(yesNo('ok no, that is wrong')).toBe('no');
    expect(yesNo('clopidogrel')).toBeNull();
  });

  it('what needs eyes goes to the screen', () => expect(nextTurn(o('Warfarin 3 mg at night ongoing except Sunday')).need).toBe('screen'));
});
