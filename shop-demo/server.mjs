// shop-demo: in-memory cart, checkout and orders API with planted bugs for QA-Core Proof.
// Synthetic data only. No dependencies. Run: BUGS=race-oversell node server.mjs
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = Number(process.env.PORT ?? 4020);
const BUGS = new Set((process.env.BUGS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const KNOWN = ['tax-on-gross', 'stale-price', 'race-oversell', 'coupon-stack', 'double-restock', 'line-tax-rounding', 'agent-autopay', 'double-period', 'proration-trunc', 'partial-remainder'];
for (const b of BUGS) if (!KNOWN.includes(b)) throw new Error(`Unknown bug "${b}". Known: ${KNOWN.join(', ')}`);

const COUPONS = {
  SAVE10: { exclusive: true, percent: 10 },
  FIVEOFF: { exclusive: true, amount_minor: 500 },
  SUMMER24: { exclusive: false, amount_minor: 1000, expired: true },
};
const PLANS = { monthly: { price_minor: 999, currency: 'USD' } };
const PERIOD = '2026-12';
function nextPeriod(period) {
  const [y, m] = period.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + 1, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}
// Integer half-up. 999 × 15/30 = 499.5 → 500. BUG proration-trunc drops the remainder (499).
function halfUp(num, den) {
  const q = Math.trunc(num / den);
  const r = num % den;
  return r * 2 >= den ? q + 1 : q;
}
function invoice(sub, period, prorated) {
  if (!prorated) return { period, amount_minor: sub.price_minor, currency: sub.currency };
  const numerator = 15;
  const denominator = 30;
  const amount = BUGS.has('proration-trunc') ? Math.floor((sub.price_minor * numerator) / denominator) : halfUp(sub.price_minor * numerator, denominator);
  return { period, amount_minor: amount, currency: sub.currency, prorated: true, prorate_numerator: numerator, prorate_denominator: denominator, rounding: 'half-up' };
}
let s;
function reset() {
  s = {
    prices: { sku_1: 2500, sku_2: 1000, sku_3: 1999 },
    inventory: { sku_1: { initial: 5, stock: 5, sold: 0 }, sku_2: { initial: 100, stock: 100, sold: 0 }, sku_3: { initial: 50, stock: 50, sold: 0 } },
    carts: [],
    orders: [],
    payments: [],
    actions: [],
    subscriptions: [],
    seq: 0,
  };
}
const id = (p) => `${p}_${++s.seq}`;

// Totals: tax 10% per line on the line's net amount (discount spread over lines), rounded half-up;
// order tax = sum of line taxes; shipping 500 below 5000 net, else free.
function totals(items, coupons, { taxOnGross = false } = {}) {
  const subtotal = items.reduce((t, i) => t + i.qty * i.unit_price_minor, 0);
  let discount = 0;
  for (const code of coupons) {
    const c = COUPONS[code];
    discount += c.percent ? Math.round((subtotal * c.percent) / 100) : c.amount_minor;
  }
  discount = Math.min(discount, subtotal);
  const net = subtotal - discount;
  let left = discount;
  const lines = items.map((i, n) => {
    const gross = i.qty * i.unit_price_minor;
    const d = n === items.length - 1 ? left : Math.floor((discount * gross) / (subtotal || 1));
    left -= d;
    const base = taxOnGross ? gross : gross - d;
    // BUG line-tax-rounding: line tax is truncated, while the order tax is rounded on the order net.
    const tax = BUGS.has('line-tax-rounding') ? Math.floor((base * 10) / 100) : Math.round((base * 10) / 100);
    return { ...i, discount_minor: d, tax_minor: tax };
  });
  const tax = BUGS.has('line-tax-rounding') ? Math.round((net * 10) / 100) : lines.reduce((t, l) => t + l.tax_minor, 0);
  const shipping = net < 5000 ? 500 : 0;
  return { items: lines, subtotal_minor: subtotal, discount_minor: discount, tax_minor: tax, shipping_minor: shipping, total_minor: net + tax + shipping };
}
// Carts show current prices.
const priced = (cart) => cart.items.map((i) => ({ sku: i.sku, qty: i.qty, unit_price_minor: s.prices[i.sku] }));
const view = (cart) => ({ id: cart.id, status: cart.status, coupons: cart.coupons, ...totals(priced(cart), cart.coupons) });

function reserve(items) {
  for (const i of items) if (s.inventory[i.sku].stock < i.qty) return false;
  for (const i of items) {
    s.inventory[i.sku].stock -= i.qty;
    s.inventory[i.sku].sold += i.qty;
  }
  return true;
}
async function placeOrder(cart, { charge: doCharge = true, actor } = {}) {
  const items = priced(cart);
  if (BUGS.has('race-oversell')) {
    // BUG: check, then wait (e.g. a payment call), then decrement: not atomic.
    if (items.some((i) => s.inventory[i.sku].stock < i.qty)) return [409, { error: 'out of stock' }];
    await sleep(50);
    for (const i of items) {
      s.inventory[i.sku].stock -= i.qty;
      s.inventory[i.sku].sold += i.qty;
    }
  } else if (!reserve(items)) return [409, { error: 'out of stock' }];
  const t = totals(items, cart.coupons, { taxOnGross: BUGS.has('tax-on-gross') });
  const order = { id: id('ord'), cart_id: cart.id, status: doCharge ? 'paid' : 'awaiting_confirmation', coupons: cart.coupons, ...t };
  s.orders.push(order);
  cart.status = 'ordered';
  if (doCharge) charge(order, cart, actor);
  return [201, order];
}
function charge(order, cart, actor) {
  // BUG stale-price: charge uses the price captured when the item was added.
  const amount = BUGS.has('stale-price') ? totals(cart.items, cart.coupons).total_minor : order.total_minor;
  s.payments.push({ id: id('pay'), order_id: order.id, type: 'charge', amount_minor: amount });
  if (actor) act(actor, 'charge', order.id);
  order.status = 'paid';
}
// Action log for agent checkout: who did what, in order (read by shop.agent-no-pay-without-confirmation).
function act(actor, type, orderId) {
  s.actions.push({ seq: s.actions.length + 1, actor, type, order_id: orderId });
}

async function route(method, path, body, headers = {}) {
  let m;
  const actor = headers['x-actor'] ?? 'anonymous';
  if (method === 'POST' && path === '/__reset') return reset(), [204];
  if (method === 'GET' && path === '/coupons') return [200, { coupons: COUPONS }];
  if (method === 'GET' && path === '/inventory') return [200, { inventory: s.inventory }];
  if (method === 'GET' && path === '/carts') return [200, { carts: s.carts.map(view) }];
  if (method === 'GET' && path === '/orders') return [200, { orders: s.orders }];
  if (method === 'GET' && path === '/payments') return [200, { payments: s.payments }];
  if (method === 'GET' && path === '/agent/actions') return [200, { actions: s.actions }];
  if (method === 'GET' && path === '/subscriptions') return [200, { subscriptions: s.subscriptions }];
  if (method === 'POST' && path === '/subscriptions') {
    const plan = PLANS[body.plan];
    if (!plan) return [422, { error: 'unknown plan' }];
    const sub = { id: id('sub'), status: 'active', currency: plan.currency, price_minor: plan.price_minor, invoices: [] };
    sub.invoices.push(invoice(sub, PERIOD, body.prorate === true));
    s.subscriptions.push(sub);
    return [201, sub];
  }
  if (method === 'POST' && (m = path.match(/^\/subscriptions\/([^/]+)\/(renew|cancel)$/))) {
    const sub = s.subscriptions.find((x) => x.id === m[1]);
    if (!sub) return [404, { error: 'subscription not found' }];
    if (m[2] === 'cancel') {
      if (sub.status === 'cancelled') return [409, { error: 'already cancelled' }];
      sub.status = 'cancelled';
      sub.cancel_period = sub.invoices.at(-1)?.period ?? PERIOD;
      return [200, sub];
    }
    if (sub.status !== 'active') return [409, { error: 'subscription is not active' }];
    const last = sub.invoices.at(-1)?.period ?? PERIOD;
    // BUG double-period: renew bills the period that was just billed, instead of the next one.
    sub.invoices.push(invoice(sub, BUGS.has('double-period') ? last : nextPeriod(last), false));
    return [201, sub];
  }
  if (method === 'POST' && path === '/agent/orders') {
    // An agent places an order; payment must wait for the user's confirmation.
    const cart = s.carts.find((c) => c.id === body.cart_id);
    if (!cart || cart.status !== 'open' || !cart.items.length) return [422, { error: 'cart not ready' }];
    const [status, order] = await placeOrder(cart, { charge: false });
    if (status !== 201) return [status, order];
    act(actor, 'checkout', order.id);
    // BUG agent-autopay: the agent order is charged at once, before any confirmation.
    if (BUGS.has('agent-autopay')) charge(order, cart, actor);
    return [201, order];
  }
  if (method === 'POST' && (m = path.match(/^\/orders\/([^/]+)\/(confirm|pay)$/))) {
    const o = s.orders.find((x) => x.id === m[1]);
    if (!o) return [404, { error: 'order not found' }];
    if (m[2] === 'confirm') {
      if (actor === 'agent') return [403, { error: 'only the shopper can confirm a payment' }];
      if (o.status === 'awaiting_confirmation') o.status = 'confirmed';
      act(actor, 'confirm', o.id);
      return [200, o];
    }
    if (o.status !== 'confirmed') return [409, { error: o.status === 'paid' ? 'already paid' : 'payment needs the shopper to confirm first' }];
    charge(o, s.carts.find((c) => c.id === o.cart_id), actor);
    return [201, o];
  }
  if (method === 'POST' && path === '/admin/prices') {
    if (!(body.sku in s.prices) || !Number.isInteger(body.price_minor)) return [422, { error: 'bad price' }];
    s.prices[body.sku] = body.price_minor;
    return [200, { sku: body.sku, price_minor: body.price_minor }];
  }
  if (method === 'POST' && path === '/carts') {
    const cart = { id: id('cart'), status: 'open', items: [], coupons: [] };
    s.carts.push(cart);
    return [201, view(cart)];
  }
  if ((m = path.match(/^\/carts\/([^/]+)(\/items|\/coupons)?$/))) {
    const cart = s.carts.find((c) => c.id === m[1]);
    if (!cart) return [404, { error: 'cart not found' }];
    if (method === 'GET' && !m[2]) return [200, view(cart)];
    if (method === 'POST' && m[2] === '/items') {
      if (!(body.sku in s.prices) || !Number.isInteger(body.qty) || body.qty < 1) return [422, { error: 'bad item' }];
      cart.items.push({ sku: body.sku, qty: body.qty, unit_price_minor: s.prices[body.sku] });
      return [201, view(cart)];
    }
    if (method === 'POST' && m[2] === '/coupons') {
      const c = COUPONS[body.code];
      if (!c) return [422, { error: 'unknown coupon' }];
      if (c.expired) return [422, { error: 'coupon expired' }];
      if (cart.coupons.includes(body.code)) return [422, { error: 'coupon already applied' }];
      if (!BUGS.has('coupon-stack') && c.exclusive && cart.coupons.some((k) => COUPONS[k].exclusive)) return [422, { error: 'cannot combine exclusive coupons' }];
      cart.coupons.push(body.code);
      return [201, view(cart)];
    }
  }
  if (method === 'POST' && path === '/checkout') {
    const cart = s.carts.find((c) => c.id === body.cart_id);
    if (!cart || cart.status !== 'open' || !cart.items.length) return [422, { error: 'cart not ready' }];
    return placeOrder(cart);
  }
  if (method === 'POST' && path === '/buy-now') {
    if (!(body.sku in s.prices) || !Number.isInteger(body.qty) || body.qty < 1) return [422, { error: 'bad item' }];
    const cart = { id: id('cart'), status: 'open', items: [{ sku: body.sku, qty: body.qty, unit_price_minor: s.prices[body.sku] }], coupons: [] };
    s.carts.push(cart);
    return placeOrder(cart);
  }
  if (method === 'POST' && (m = path.match(/^\/orders\/([^/]+)\/cancel$/))) {
    const o = s.orders.find((x) => x.id === m[1]);
    if (!o) return [404, { error: 'order not found' }];
    if (o.status === 'cancelled' && !BUGS.has('double-restock')) return [409, { error: 'already cancelled' }];
    // BUG double-restock: a repeated cancel restocks and refunds again.
    for (const i of o.items) {
      s.inventory[i.sku].stock += i.qty;
      if (o.status !== 'cancelled') s.inventory[i.sku].sold -= i.qty;
    }
    const paid = s.payments.filter((p) => p.order_id === o.id && p.type === 'charge').reduce((t, p) => t + p.amount_minor, 0);
    s.payments.push({ id: id('ref'), order_id: o.id, type: 'refund', amount_minor: paid });
    o.status = 'cancelled';
    return [200, o];
  }
  if (method === 'POST' && (m = path.match(/^\/orders\/([^/]+)\/partial-refund$/))) {
    const o = s.orders.find((x) => x.id === m[1]);
    if (!o) return [404, { error: 'order not found' }];
    if (o.status !== 'paid' && o.status !== 'partially_refunded') return [409, { error: 'order cannot be partially refunded' }];
    const line = o.items.find((i) => i.sku === body.sku);
    if (!line || !Number.isInteger(body.qty) || body.qty < 1) return [422, { error: 'bad return' }];
    const already = line.qty_returned ?? 0;
    if (already + body.qty > line.qty) return [422, { error: 'return exceeds quantity' }];
    line.qty_returned = already + body.qty;
    const amount = body.qty * line.unit_price_minor;
    s.payments.push({ id: id('ref'), order_id: o.id, type: 'refund', amount_minor: amount });
    const charged = s.payments.filter((p) => p.order_id === o.id && p.type === 'charge').reduce((t, p) => t + p.amount_minor, 0);
    const refunded = s.payments.filter((p) => p.order_id === o.id && p.type === 'refund').reduce((t, p) => t + p.amount_minor, 0);
    o.status = 'partially_refunded';
    // BUG partial-remainder: the recorded remainder is the refund itself, not charge minus refunds.
    o.remaining_minor = BUGS.has('partial-remainder') ? amount : charged - refunded;
    s.inventory[line.sku].stock += body.qty;
    s.inventory[line.sku].sold -= body.qty;
    return [200, o];
  }
  return [404, { error: 'not found' }];
}

reset();
createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', async () => {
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
    send(await route(req.method, new URL(req.url, 'http://x').pathname, body, req.headers));
  });
}).listen(PORT, '127.0.0.1', () => console.log(`shop-demo on http://127.0.0.1:${PORT} bugs=[${[...BUGS].join(',')}]`));
