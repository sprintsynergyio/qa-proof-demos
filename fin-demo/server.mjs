// fin-demo: in-memory wallet and payments API with planted bugs for QA-Core Proof.
// Synthetic data only. No dependencies. Run: BUGS=double-charge node server.mjs
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 4010);
const BUGS = new Set((process.env.BUGS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const KNOWN = ['unbalanced-ledger', 'double-charge', 'float-rounding', 'over-refund', 'pan-in-logs', 'idor'];
// Demo users (x-user header). Requests without x-user act as the operator (demo simplification).
const OWNERS = { acc_1: 'alice', acc_2: 'bob' };
// BUG idor: account reads and transfers do not check that the caller owns the account.
const canUse = (user, account) => user === undefined || BUGS.has('idor') || OWNERS[account] === user;
for (const b of BUGS) if (!KNOWN.includes(b)) throw new Error(`Unknown bug "${b}". Known: ${KNOWN.join(', ')}`);

let state;
function reset() {
  state = { balances: { acc_1: 100000, acc_2: 50000, merchant: 100000, fees: 0, equity: -250000 }, ledger: [], payments: [], logs: [], seq: 0 };
  post('open-1', 'equity', 'acc_1', 100000);
  post('open-2', 'equity', 'acc_2', 50000);
  post('open-3', 'equity', 'merchant', 100000);
}
// Ledger only (balances are set by the caller); opening balances are already in state.balances.
function post(txId, from, to, amount) {
  state.ledger.push({ txId, account: from, direction: 'debit', amount_minor: amount });
  state.ledger.push({ txId, account: to, direction: 'credit', amount_minor: amount });
}
function move(txId, from, to, amount) {
  post(txId, from, to, amount);
  state.balances[from] -= amount;
  state.balances[to] += amount;
}
const id = (p) => `${p}_${++state.seq}`;
const last4 = (pan) => String(pan).replace(/\D/g, '').slice(-4);
const log = (line) => state.logs.push(`${new Date().toISOString()} ${line}`);

function transfer({ from, to, amount_minor: amount }, user) {
  if (!canUse(user, from)) return [403, { error: 'not your account' }];
  if (!Number.isInteger(amount) || amount <= 0) return [422, { error: 'amount_minor must be a positive integer' }];
  const txId = id('tx');
  const fee = amount * 0.015;
  if (BUGS.has('unbalanced-ledger') && amount > 10000) {
    // BUG: credit leg never written; money leaves acc_1 and vanishes.
    state.ledger.push({ txId, account: from, direction: 'debit', amount_minor: amount });
    state.balances[from] -= amount;
  } else {
    move(txId, from, to, amount);
  }
  const roundedFee = Math.round(fee);
  post(`${txId}-fee`, from, 'fees', roundedFee);
  if (BUGS.has('float-rounding')) {
    // BUG: balances use the unrounded float fee; the ledger uses the rounded fee.
    state.balances[from] -= fee;
    state.balances.fees += fee;
  } else {
    state.balances[from] -= roundedFee;
    state.balances.fees += roundedFee;
  }
  return [201, { id: txId, fee_minor: roundedFee }];
}

function pay(body, key) {
  const { account, amount_minor: amount, currency, card_number } = body;
  if (card_number) log(`card payment card=${BUGS.has('pan-in-logs') ? card_number : `****${last4(card_number)}`} amount=${amount}`);
  if (!Number.isInteger(amount) || amount <= 0) {
    const err = { error: 'amount_minor must be a positive integer' };
    if (card_number) err.card = BUGS.has('pan-in-logs') ? card_number : `****${last4(card_number)}`;
    return [422, err];
  }
  if (key && !BUGS.has('double-charge')) {
    const existing = state.payments.find((p) => p.idempotency_key === key);
    if (existing) return [200, existing];
  }
  const p = { id: id('pay'), idempotency_key: key ?? null, account, amount_minor: amount, currency, card_last4: card_number ? last4(card_number) : null, refunds: [] };
  state.payments.push(p);
  move(p.id, account, 'merchant', amount);
  return [201, p];
}

function refund(paymentId, { amount_minor: amount, currency }) {
  const p = state.payments.find((x) => x.id === paymentId);
  if (!p) return [404, { error: 'payment not found' }];
  if (!Number.isInteger(amount) || amount <= 0) return [422, { error: 'amount_minor must be a positive integer' }];
  const refunded = p.refunds.reduce((s, r) => s + r.amount_minor, 0);
  if (!BUGS.has('over-refund') && refunded + amount > p.amount_minor) return [422, { error: 'refund exceeds captured amount' }];
  const r = { id: id('ref'), amount_minor: amount, currency: currency ?? p.currency };
  p.refunds.push(r);
  move(r.id, 'merchant', p.account, amount);
  return [201, r];
}

reset();
createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const send = ([status, body]) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    let body = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      return send([400, { error: 'invalid JSON' }]);
    }
    const url = new URL(req.url, 'http://x');
    const m = url.pathname.match(/^\/payments\/([^/]+)\/refunds$/);
    const a = url.pathname.match(/^\/accounts\/([^/]+)(\/transactions)?$/);
    const user = req.headers['x-user'];
    if (req.method === 'POST' && url.pathname === '/__reset') return reset(), send([204]);
    if (req.method === 'POST' && url.pathname === '/transfers') return send(transfer(body, user));
    if (req.method === 'GET' && a) {
      if (!(a[1] in OWNERS) || !canUse(user, a[1])) return send([404, { error: 'account not found' }]);
      const view = { id: a[1], owner: OWNERS[a[1]], balance_minor: state.balances[a[1]] };
      return send([200, a[2] ? { ...view, entries: state.ledger.filter((e) => e.account === a[1]) } : view]);
    }
    if (req.method === 'POST' && url.pathname === '/payments') return send(pay(body, req.headers['idempotency-key']));
    if (req.method === 'POST' && m) return send(refund(m[1], body));
    if (req.method === 'GET' && url.pathname === '/accounts') return send([200, { accounts: state.balances }]);
    if (req.method === 'GET' && url.pathname === '/ledger') return send([200, { entries: state.ledger }]);
    if (req.method === 'GET' && url.pathname === '/payments') return send([200, { payments: state.payments }]);
    if (req.method === 'GET' && url.pathname === '/__logs') return send([200, { lines: state.logs }]);
    send([404, { error: 'not found' }]);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`fin-demo on http://127.0.0.1:${PORT} bugs=[${[...BUGS].join(',')}]`));
