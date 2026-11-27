# Demo apps plan (v0.1)

Common design: Node 22 + TypeScript, no database (in-memory state), `POST /__reset` restores seed data, read-only state endpoints for Proof to observe. Bugs are toggled with env `BUGS=name1,name2` (default: none). Each app ships `proof.yaml` and a script that runs Proof once clean and once per bug, asserting the expected verdicts (this is our release gate: 100% of planted bugs caught).

## fin-demo (port 4010): wallet and payments API
Endpoints: `POST /payments` (idempotency-key header), `POST /payments/:id/refunds`, `POST /transfers`, `GET /accounts`, `GET /ledger`, `GET /payments/:id`, `GET /__logs` (simulated app log), `POST /__reset`.

| Bug flag | Planted bug | Check that must FAIL |
|---|---|---|
| `unbalanced-ledger` | transfer writes the debit leg but not the credit leg on amounts over 10,000 minor units | `fin.ledger-balanced` |
| `double-charge` | idempotency key ignored on retry: second charge created | `fin.no-double-charge` |
| `float-rounding` | fees computed with floats; balance drifts by 1 minor unit from ledger | `fin.balance-matches-ledger` |
| `over-refund` | refund total not capped at captured amount | `fin.refund-within-capture` |
| `pan-in-logs` | full card number written to `/__logs` and echoed in a 4xx error body | `fin.no-card-data-exposed` |

## shop-demo (port 4020): cart, checkout and orders API
Endpoints: `POST /carts`, `POST /carts/:id/items`, `POST /carts/:id/coupons`, `GET /carts/:id`, `POST /checkout`, `GET /orders/:id`, `POST /orders/:id/cancel`, `GET /inventory`, `GET /payments`, `POST /__reset`.

| Bug flag | Planted bug | Check that must FAIL |
|---|---|---|
| `tax-on-gross` | order tax computed before discount, so order total differs from cart total | `shop.totals-consistent` |
| `stale-price` | checkout charges the old price after a price change shown in cart | `shop.price-charged-matches-shown` |
| `race-oversell` | stock check and decrement not atomic; concurrent checkouts oversell | `shop.no-oversell` |
| `coupon-stack` | exclusive coupons can be stacked | `shop.coupon-rules` |
| `double-restock` | cancel restores stock twice and refunds twice when called twice | `shop.refund-restores` |

## Schedule
- Tue: fin-demo + FinProof checks; clean run PASS, each bug FAIL.
- Wed: shop-demo + ShopProof checks; same gate.
- Thu: GitHub Action runs both demos in CI; docs and demo GIFs.
