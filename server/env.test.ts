import { describe, expect, it } from 'vitest';
import { parseDotEnv } from './env';

describe('.env parser', () => {
  it('reads plain, quoted, exported and commented lines', () => {
    const v = parseDotEnv(['# comment', 'A=1', 'export B = two ', 'C="x # y"', "D='q'", 'E=val # note', 'bad line', 'F='].join('\n'));
    expect(v).toEqual({ A: '1', B: 'two', C: 'x # y', D: 'q', E: 'val', F: '' });
  });
});
