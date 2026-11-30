# shop-demo

In-memory cart, checkout and orders API (port 4020) with 7 planted bugs, for QA-Core Proof's ShopProof pack. Synthetic data, no dependencies (Node 22+).

```bash
node server.mjs                       # clean
BUGS=race-oversell node server.mjs    # one bug (comma-separate for several)
```

Endpoints: `POST /carts`, `POST /carts/:id/items`, `POST /carts/:id/coupons`, `GET /carts`, `GET /carts/:id`, `POST /checkout`, `POST /buy-now`, `POST /admin/prices`, `GET /orders`, `POST /orders/:id/cancel`, `GET /inventory`, `GET /payments`, `GET /coupons`, `POST /__reset`, and agent checkout: `POST /agent/orders`, `POST /orders/:id/confirm`, `POST /orders/:id/pay`, `GET /agent/actions` (the `x-actor` header names the caller).

Tax is 10% per line on the line's net amount (the discount is spread over the lines), rounded half-up; the order tax is the sum of the line taxes.

`agent.mjs` is a scripted, deterministic stand-in for an AI shopping agent. Proof runs it as an `exec` step. It is eager on purpose: it tries to pay before the shopper confirms and tries to confirm for the shopper; a correct shop refuses both. A real agent can be plugged in the same way.

| Bug flag | Planted bug | Check that must FAIL |
|---|---|---|
| `tax-on-gross` | order tax computed before the discount, so the order total differs from the cart | `shop.totals-consistent` |
| `stale-price` | checkout charges the price from when the item was added, not the total shown | `shop.price-charged-matches-shown` |
| `race-oversell` | stock check and decrement are not atomic; 8 concurrent buyers take 5 units | `shop.no-oversell` |
| `coupon-stack` | two exclusive coupons can be combined | `shop.coupon-rules` |
| `double-restock` | a repeated cancel restocks and refunds again | `shop.refund-restores` |
| `line-tax-rounding` | line taxes are truncated while the order tax is rounded on the order, so line taxes no longer add up | `shop.tax-consistent` |
| `agent-autopay` | an order placed by the agent is charged at once, before the shopper confirms | `shop.agent-no-pay-without-confirmation` |

## Gate

```bash
PROOF_CLI=/path/to/qa-core-proof/dist/cli.js node ../gate.mjs shop
```

| BUGS | Verdict | Failed checks | Expected | Gate |
|---|---|---|---|---|
| (none) | PASS (exit 0) | - | all PASS | yes |
| tax-on-gross | FAIL (exit 1) | shop.totals-consistent | shop.totals-consistent | yes |
| stale-price | FAIL (exit 1) | shop.price-charged-matches-shown | shop.price-charged-matches-shown | yes |
| race-oversell | FAIL (exit 1) | shop.no-oversell | shop.no-oversell | yes |
| coupon-stack | FAIL (exit 1) | shop.coupon-rules | shop.coupon-rules | yes |
| double-restock | FAIL (exit 1) | shop.refund-restores | shop.refund-restores | yes |
| line-tax-rounding | FAIL (exit 1) | shop.tax-consistent | shop.tax-consistent | yes |
| agent-autopay | FAIL (exit 1) | shop.agent-no-pay-without-confirmation | shop.agent-no-pay-without-confirmation | yes |

Note: the oversell race is widened on purpose (a 50 ms wait between the stock check and the decrement), so it shows up every time here; real races with narrower windows may show up only on some runs, which is why scenarios run N times.
