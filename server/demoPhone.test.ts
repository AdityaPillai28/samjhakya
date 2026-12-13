import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Store, demoPhone } from './store';

const dirs: string[] = [];
afterEach(() => {
  delete process.env.DEMO_PHONE;
  while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true });
});
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-demo-'));
  dirs.push(d);
  return d;
};

describe('DEMO_PHONE: the demo family number comes from the environment, not the repo', () => {
  it('formats a bare Indian number and keeps an international one', () => {
    expect(demoPhone('9876543210')).toBe('+91 98765 43210');
    expect(demoPhone('+44 20 7946 0000')).toBe('+442079460000');
    expect(demoPhone('')).toBeNull();
    expect(demoPhone(undefined)).toBeNull();
  });

  it('sets Ramesh Kumar’s number on a fresh ward and on a saved one, and nobody else’s', () => {
    const dir = tmp();
    const before = new Store(dir).snapshot.patients.find((p) => p.id === 'sunita')!.phone;
    process.env.DEMO_PHONE = '9876543210';
    const store = new Store(dir); // saved ward, loaded again
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')!.phone).toBe('+91 98765 43210');
    expect(store.snapshot.patients.find((p) => p.id === 'sunita')!.phone).toBe(before);
    expect(new Store(tmp()).snapshot.patients.find((p) => p.id === 'ramesh')!.phone).toBe('+91 98765 43210'); // fresh ward
  });
});
