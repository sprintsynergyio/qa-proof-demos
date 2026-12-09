// Release gate: clean app -> PASS; each planted bug -> FAIL caught by exactly its check.
// Usage: PROOF_CLI=/path/to/qa-core-proof/dist/cli.js node gate.mjs [fin|shop|care|ins|all] [repeat]
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const cli = process.env.PROOF_CLI ?? 'qa-core-proof';
const suites = {
  fin: {
    port: '4010',
    cases: [
      ['(none)', '', 'all PASS'],
      ['unbalanced-ledger', 'unbalanced-ledger', 'fin.ledger-balanced'],
      ['double-charge', 'double-charge', 'fin.no-double-charge'],
      ['float-rounding', 'float-rounding', 'fin.balance-matches-ledger'],
      ['over-refund', 'over-refund', 'fin.refund-within-capture'],
      ['pan-in-logs', 'pan-in-logs', 'fin.no-card-data-exposed'],
      ['idor', 'idor', 'fin.no-cross-account-access'],
      ['fx-truncate', 'fx-truncate', 'fin.fx-rounding'],
      ['double-chargeback', 'double-chargeback', 'fin.chargeback-consistent'],
    ],
  },
  shop: {
    port: '4020',
    cases: [
      ['(none)', '', 'all PASS'],
      ['tax-on-gross', 'tax-on-gross', 'shop.totals-consistent'],
      ['stale-price', 'stale-price', 'shop.price-charged-matches-shown'],
      ['race-oversell', 'race-oversell', 'shop.no-oversell'],
      ['coupon-stack', 'coupon-stack', 'shop.coupon-rules'],
      ['double-restock', 'double-restock', 'shop.refund-restores'],
      ['line-tax-rounding', 'line-tax-rounding', 'shop.tax-consistent'],
      ['agent-autopay', 'agent-autopay', 'shop.agent-no-pay-without-confirmation'],
      ['double-period', 'double-period', 'shop.subscription-consistent'],
      ['proration-trunc', 'proration-trunc', 'shop.subscription-consistent'],
      ['partial-remainder', 'partial-remainder', 'shop.partial-refund'],
    ],
  },
  // CareProof: synthetic patients only, FHIR-shaped resources.
  care: {
    port: '4030',
    cases: [
      ['(none)', '', 'all PASS'],
      ['cross-patient', 'cross-patient', 'care.no-cross-patient-access'],
      ['phi-in-logs', 'phi-in-logs', 'care.no-patient-data-in-logs'],
      ['unaudited-read', 'unaudited-read', 'care.access-audited'],
      ['fhir-search-leak', 'fhir-search-leak', 'care.fhir-bundle-scoped'],
    ],
  },
  ins: {
    port: '4040',
    cases: [
      ['(none)', '', 'all PASS'],
      ['premium-before-discount', 'premium-before-discount', 'ins.premium-consistent'],
      ['deductible-twice', 'deductible-twice', 'ins.claim-consistent'],
      ['double-payout', 'double-payout', 'ins.payout-matches-claim'],
    ],
  },
};
const which = process.argv[2] ?? 'all';
const repeat = Number(process.argv[3] ?? 1);
let ok = true;
for (const name of which === 'all' ? Object.keys(suites) : [which]) {
  const { port, cases } = suites[name];
  const dir = join(root, `${name}-demo`);
  const rows = [];
  for (const [label, bugs, expected] of cases) {
    let passes = 0;
    let last = '';
    for (let r = 0; r < repeat; r++) {
      const srv = spawn(process.execPath, [join(dir, 'server.mjs')], { env: { ...process.env, BUGS: bugs, PORT: port }, stdio: 'ignore' });
      await sleep(400);
      let out = '';
      let code = 0;
      try {
        out = execFileSync(cli.endsWith('.js') ? process.execPath : cli, [...(cli.endsWith('.js') ? [cli] : []), 'run', '--config', join(dir, 'proof.yaml'), '--out', join(dir, 'proof-evidence')], { encoding: 'utf8' });
      } catch (e) {
        out = e.stdout ?? '';
        code = e.status ?? 99;
      }
      srv.kill();
      await sleep(150);
      const failed = [...out.matchAll(/^\s+FAIL\s+(\S+)/gm)].map((m) => m[1]);
      const verdict = /Verdict: (\w+)/.exec(out)?.[1] ?? 'ERROR';
      const pass = expected === 'all PASS' ? verdict === 'PASS' && code === 0 : verdict === 'FAIL' && code === 1 && failed.length === 1 && failed[0] === expected;
      if (pass) passes++;
      last = `${verdict} (exit ${code}) | ${failed.join(', ') || '-'}`;
    }
    ok &&= passes === repeat;
    rows.push(`| ${label} | ${last} | ${expected} | ${passes === repeat ? 'yes' : 'NO'}${repeat > 1 ? ` (${passes}/${repeat})` : ''} |`);
  }
  console.log(`\n${name}-demo\n| BUGS | Verdict | Failed checks | Expected | Gate |\n|---|---|---|---|---|\n${rows.join('\n')}`);
}
process.exit(ok ? 0 : 1);
