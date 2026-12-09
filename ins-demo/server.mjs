// ins-demo: in-memory policy, claim and payout API with planted bugs for InsProof.
// Synthetic data only. No dependencies. Run: BUGS=double-payout node server.mjs
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 4040);
const BUGS = new Set((process.env.BUGS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const KNOWN = ['premium-before-discount', 'deductible-twice', 'double-payout'];
for (const b of BUGS) if (!KNOWN.includes(b)) throw new Error(`Unknown bug "${b}". Known: ${KNOWN.join(', ')}`);

let s;
function reset() {
  s = { policies: [], claims: [], payouts: [], seq: 0 };
}
const id = (p) => `${p}_${++s.seq}`;
function halfUp(num, den) {
  const q = Math.trunc(num / den);
  const r = num % den;
  return r * 2 >= den ? q + 1 : q;
}
function split(total, n) {
  const base = Math.floor(total / n);
  const rem = total - base * n;
  return Array.from({ length: n }, (_, i) => ({ seq: i + 1, amount_minor: base + (i === n - 1 ? rem : 0) }));
}

function bind(body) {
  const coverages = Array.isArray(body.coverages) ? body.coverages : [];
  if (!coverages.length || coverages.some((c) => !Number.isInteger(c.premium_minor) || c.premium_minor < 0)) return [422, { error: 'coverages need non-negative integer premium_minor' }];
  const discount = body.discount_minor ?? 0;
  const fee = body.fee_minor ?? 0;
  const taxBps = body.tax_bps ?? 0;
  const deductible = body.deductible_minor ?? 0;
  const limit = body.limit_minor ?? 0;
  const n = body.installments ?? 1;
  if (![discount, fee, deductible, limit].every((v) => Number.isInteger(v) && v >= 0) || !Number.isInteger(taxBps) || taxBps < 0) return [422, { error: 'discount, fee, tax_bps, deductible and limit must be non-negative integers' }];
  if (!Number.isInteger(n) || n < 1 || n > 12) return [422, { error: 'installments must be 1-12' }];
  const cover = coverages.reduce((t, c) => t + c.premium_minor, 0);
  if (discount > cover) return [422, { error: 'discount exceeds coverage premiums' }];
  const tax = halfUp((cover - discount) * taxBps, 10000);
  const premium = cover - discount + fee + tax;
  // BUG premium-before-discount: the written premium does not subtract the discount. Installments follow that figure.
  const written = BUGS.has('premium-before-discount') ? cover + fee + tax : premium;
  const policy = {
    id: id('pol'),
    currency: typeof body.currency === 'string' ? body.currency : 'USD',
    coverages,
    discount_minor: discount,
    fee_minor: fee,
    tax_minor: tax,
    premium_minor: written,
    deductible_minor: deductible,
    limit_minor: limit,
    installments: split(written, n),
  };
  s.policies.push(policy);
  return [201, policy];
}
function claim(policyId, body) {
  const policy = s.policies.find((p) => p.id === policyId);
  if (!policy) return [404, { error: 'policy not found' }];
  const incurred = body.incurred_minor;
  if (!Number.isInteger(incurred) || incurred < 0) return [422, { error: 'incurred_minor must be a non-negative integer' }];
  const times = BUGS.has('deductible-twice') ? 2 : 1;
  const raw = Math.max(0, incurred - times * policy.deductible_minor);
  const approved = Math.min(policy.limit_minor, raw);
  const row = {
    id: id('clm'),
    policy_id: policy.id,
    currency: policy.currency,
    status: approved === 0 ? 'denied' : 'approved',
    incurred_minor: incurred,
    deductible_minor: policy.deductible_minor,
    limit_minor: policy.limit_minor,
    approved_minor: approved,
  };
  s.claims.push(row);
  return [201, row];
}
function pay(claimId) {
  const claim = s.claims.find((c) => c.id === claimId);
  if (!claim) return [404, { error: 'claim not found' }];
  if (claim.status !== 'approved' || claim.approved_minor <= 0) return [409, { error: 'claim is not payable' }];
  if (s.payouts.some((p) => p.claim_id === claim.id) && !BUGS.has('double-payout')) return [409, { error: 'already paid' }];
  const row = { id: id('po'), claim_id: claim.id, amount_minor: claim.approved_minor, currency: claim.currency };
  s.payouts.push(row);
  // BUG double-payout: the same approved amount is paid twice.
  if (BUGS.has('double-payout')) s.payouts.push({ ...row, id: id('po') });
  return [201, row];
}

function route(method, path, body) {
  let m;
  if (method === 'POST' && path === '/__reset') return reset(), [204];
  if (method === 'GET' && path === '/policies') return [200, { policies: s.policies }];
  if (method === 'GET' && path === '/claims') return [200, { claims: s.claims }];
  if (method === 'GET' && path === '/payouts') return [200, { payouts: s.payouts }];
  if (method === 'POST' && path === '/policies') return bind(body);
  if (method === 'POST' && (m = path.match(/^\/policies\/([^/]+)\/claims$/))) return claim(m[1], body);
  if (method === 'POST' && (m = path.match(/^\/claims\/([^/]+)\/payout$/))) return pay(m[1]);
  return [404, { error: 'not found' }];
}

reset();
createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    let body = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: 'invalid JSON' }));
    }
    const [status, out] = route(req.method, new URL(req.url, 'http://x').pathname, body);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(out === undefined ? '' : JSON.stringify(out));
  });
}).listen(PORT, '127.0.0.1', () => console.log(`ins-demo on http://127.0.0.1:${PORT} bugs=[${[...BUGS].join(',')}]`));
