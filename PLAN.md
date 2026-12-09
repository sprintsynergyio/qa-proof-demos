# Demo apps plan

Status: v0.1 (5 bugs per app) shipped Nov 29; v0.2 added `idor`, `line-tax-rounding` and `agent-autopay` (see each app's README for the current endpoints and bugs). v0.3 adds `care-demo` (experimental CareProof target, port 4030, 3 bugs: `cross-patient`, `phi-in-logs`, `unaudited-read`; see care-demo/README.md). v0.4 adds `ins-demo` (port 4040, premium, claim and payout; bugs `premium-before-discount`, `deductible-twice`, `double-payout`) and moves care-demo off experimental, with FHIR-shaped synthetic Patient, Observation and AuditEvent resources and bug `fhir-search-leak`. The schedule below is the original v0.1 plan, kept for history.

Common design: plain Node 22 (no dependencies), no database (in-memory state), `POST /__reset` restores seed data, read-only state endpoints for Proof to observe. Bugs are toggled with env `BUGS=name1,name2` (default: none). Each app ships `proof.yaml` and a script that runs Proof once clean and once per bug, asserting the expected verdicts (this is our release gate: 100% of planted bugs caught).

## fin-demo (port 4010): wallet and payments API
Endpoints: `POST /payments` (idempotency-key header), `POST /payments/:id/refunds`, `POST /transfers`, `GET /accounts`, `GET /ledger`, `GET /payments/:id`, `GET /__logs` (simulated app log), `POST /__reset`.

| Bug flag | Planted bug | Check that must FAIL |
|---|---|---|
| `unbalanced-ledger` | transfer writes the debit leg but not the credit leg on amounts over 10,000 minor units | `fin.ledger-balanced` |
| `double-charge` | idempotency key ignored on retry: second charge created | `fin.no-double-charge` |
| `float-rounding` | fees computed with floats; balance drifts by 1 minor unit from ledger | `fin.balance-matches-ledger` |
| `over-refund` | refund total not capped at captured amount | `fin.refund-within-capture` |
| `pan-in-logs` | full card number written to `/__logs` and echoed in a 4xx error body | `fin.no-card-data-exposed` |
| `idor` (v0.2) | account reads and transfers skip the owner check | `fin.no-cross-account-access` |
| `fx-truncate` | FX conversion drops the remainder instead of the stated rounding | `fin.fx-rounding` |
| `double-chargeback` | the same dispute id is recorded twice | `fin.chargeback-consistent` |

## shop-demo (port 4020): cart, checkout and orders API
Endpoints: `POST /carts`, `POST /carts/:id/items`, `POST /carts/:id/coupons`, `GET /carts/:id`, `POST /checkout`, `GET /orders/:id`, `POST /orders/:id/cancel`, `GET /inventory`, `GET /payments`, `POST /__reset`.

| Bug flag | Planted bug | Check that must FAIL |
|---|---|---|
| `tax-on-gross` | order tax computed before discount, so order total differs from cart total | `shop.totals-consistent` |
| `stale-price` | checkout charges the old price after a price change shown in cart | `shop.price-charged-matches-shown` |
| `race-oversell` | stock check and decrement not atomic; concurrent checkouts oversell | `shop.no-oversell` |
| `coupon-stack` | exclusive coupons can be stacked | `shop.coupon-rules` |
| `double-restock` | cancel restores stock twice and refunds twice when called twice | `shop.refund-restores` |
| `line-tax-rounding` (v0.2) | line taxes truncated while the order tax is rounded on the order | `shop.tax-consistent` |
| `agent-autopay` (v0.2) | agent orders are charged before the shopper confirms | `shop.agent-no-pay-without-confirmation` |
| `double-period` | renewing a subscription bills the same period again | `shop.subscription-consistent` |
| `proration-trunc` | a 15/30 proration is truncated instead of rounded half-up | `shop.subscription-consistent` |
| `partial-remainder` | a partial refund records the refund as the remainder | `shop.partial-refund` |

## Schedule (v0.1, done)
- Tue: fin-demo + FinProof checks; clean run PASS, each bug FAIL.
- Wed: shop-demo + ShopProof checks; same gate.
- Thu: GitHub Action runs both demos in CI; docs and demo GIFs.
