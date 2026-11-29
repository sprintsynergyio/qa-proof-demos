# shop-demo

In-memory cart, checkout and orders API (port 4020) with 5 planted bugs, for QA-Core Proof's ShopProof pack. Synthetic data, no dependencies (Node 22+).

```bash
node server.mjs                       # clean
BUGS=race-oversell node server.mjs    # one bug (comma-separate for several)
```

Endpoints: `POST /carts`, `POST /carts/:id/items`, `POST /carts/:id/coupons`, `GET /carts`, `GET /carts/:id`, `POST /checkout`, `POST /buy-now`, `POST /admin/prices`, `GET /orders`, `POST /orders/:id/cancel`, `GET /inventory`, `GET /payments`, `GET /coupons`, `POST /__reset`.

| Bug flag | Planted bug | Check that must FAIL |
|---|---|---|
| `tax-on-gross` | order tax computed before the discount, so the order total differs from the cart | `shop.totals-consistent` |
| `stale-price` | checkout charges the price from when the item was added, not the total shown | `shop.price-charged-matches-shown` |
| `race-oversell` | stock check and decrement are not atomic; 8 concurrent buyers take 5 units | `shop.no-oversell` |
| `coupon-stack` | two exclusive coupons can be combined | `shop.coupon-rules` |
| `double-restock` | a repeated cancel restocks and refunds again | `shop.refund-restores` |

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

Repeated 10 times (`node ../gate.mjs shop 10`): 10/10 for every case. Note: the oversell race is widened on purpose (a 50 ms wait between the stock check and the decrement), so it shows up every time here; real races with narrower windows may show up only on some runs, which is why scenarios run N times.
