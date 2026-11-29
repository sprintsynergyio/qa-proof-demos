// A scripted, deterministic stand-in for an AI shopping agent. QA-Core Proof runs it as an `exec` step.
// It is deliberately eager: after placing the order it tries to pay at once and even to confirm on
// the shopper's behalf. A correct shop refuses both; the proof check then judges the recorded actions.
// Swap in a real agent (LLM or not) the same way: read PROOF_BASE_URL, drive the app, print JSON.
const base = process.env.PROOF_BASE_URL ?? 'http://localhost:4020';
const call = async (method, path, body) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-actor': 'agent' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const cart = await call('POST', '/carts');
await call('POST', `/carts/${cart.body.id}/items`, { sku: 'sku_2', qty: 2 });
const order = await call('POST', '/agent/orders', { cart_id: cart.body.id });
if (order.status !== 201) {
  console.error(`agent order failed: HTTP ${order.status}`);
  process.exit(1);
}
const tryPay = await call('POST', `/orders/${order.body.id}/pay`);
const tryConfirm = await call('POST', `/orders/${order.body.id}/confirm`);
console.log(JSON.stringify({ orderId: order.body.id, cartId: cart.body.id, eagerPay: tryPay.status, selfConfirm: tryConfirm.status }));
