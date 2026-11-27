// Release gate: clean app -> PASS; each planted bug -> FAIL caught by its check.
// Usage: PROOF_CLI=/path/to/qa-core-proof/dist/cli.js node gate.mjs
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const cli = process.env.PROOF_CLI ?? 'qa-core-proof';
const cases = [
  ['(none)', '', 'all PASS'],
  ['unbalanced-ledger', 'unbalanced-ledger', 'fin.ledger-balanced'],
  ['double-charge', 'double-charge', 'fin.no-double-charge'],
  ['float-rounding', 'float-rounding', 'fin.balance-matches-ledger'],
  ['over-refund', 'over-refund', 'fin.refund-within-capture'],
  ['pan-in-logs', 'pan-in-logs', 'fin.no-card-data-exposed'],
];
const rows = [];
let ok = true;
for (const [label, bugs, expected] of cases) {
  const srv = spawn(process.execPath, [join(here, 'server.mjs')], { env: { ...process.env, BUGS: bugs, PORT: '4010' }, stdio: 'ignore' });
  await sleep(400);
  let out = '';
  let code = 0;
  try {
    out = execFileSync(cli.endsWith('.js') ? process.execPath : cli, [...(cli.endsWith('.js') ? [cli] : []), 'run', '--config', join(here, 'proof.yaml'), '--out', join(here, 'proof-evidence')], { encoding: 'utf8' });
  } catch (e) {
    out = e.stdout ?? '';
    code = e.status ?? 99;
  }
  srv.kill();
  await sleep(150);
  const failed = [...out.matchAll(/^\s+FAIL\s+(\S+)/gm)].map((m) => m[1]);
  const verdict = /Verdict: (\w+)/.exec(out)?.[1] ?? 'ERROR';
  const pass = expected === 'all PASS' ? verdict === 'PASS' && code === 0 : verdict === 'FAIL' && code === 1 && failed.length === 1 && failed[0] === expected;
  ok &&= pass;
  rows.push(`| ${label} | ${verdict} (exit ${code}) | ${failed.join(', ') || '-'} | ${expected} | ${pass ? 'yes' : 'NO'} |`);
}
console.log('| BUGS | Verdict | Failed checks | Expected | Gate |\n|---|---|---|---|---|\n' + rows.join('\n'));
process.exit(ok ? 0 : 1);
