import { describe, expect, it } from 'vitest';
import { en } from './en';
import { si } from './si';
import { ta } from './ta';

type Tree = { [k: string]: string | Tree };
function flat(o: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'string') out[prefix + k] = v;
    else Object.assign(out, flat(v, `${prefix}${k}.`));
  }
  return out;
}
const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

const E = flat(en as unknown as Tree);

describe.each([
  ['Sinhala', si],
  ['Tamil', ta],
])('%s translation', (_name, dict) => {
  const D = flat(dict as unknown as Tree);

  it('has every English key and no extra keys', () => {
    expect(Object.keys(D).sort()).toEqual(Object.keys(E).sort());
  });

  it('has no empty texts', () => {
    expect(Object.entries(D).filter(([, v]) => !v.trim())).toEqual([]);
  });

  it('keeps the same {{placeholders}} as English', () => {
    const wrong = Object.keys(E).filter((k) => D[k] !== undefined && vars(D[k]).join() !== vars(E[k]).join());
    expect(wrong).toEqual([]);
  });
});
