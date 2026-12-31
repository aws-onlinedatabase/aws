import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { KINDS, kindOf } from '../src/shared/notices.ts';
it('every problem the app can find has one switch', () => {
  const src = readFileSync('src/shared/rules.ts', 'utf8') + readFileSync('src/worker/monitor.ts', 'utf8') + readFileSync('src/worker/care.ts', 'utf8');
  const rules = [...src.matchAll(/(?:\badd\(|rule: )(['`])([a-z][^'`]*)\1/g)].map((m) => m[2].replace(/\$\{.*/, 'x')); expect(rules.length).toBeGreaterThan(11);
  for (const r of rules) expect([r, KINDS.filter((k) => k.match.test(r)).length]).toEqual([r, 1]);
  expect(new Set(rules.map(kindOf)).size).toBe(KINDS.length);
});
