# fin-demo

In-memory wallet and payments API (port 4010) with 8 planted bugs for FinProof. Plain Node 22, no dependencies, synthetic data only (test card 4111 1111 1111 1111).

```bash
node server.mjs                       # clean
BUGS=double-charge node server.mjs    # one planted bug (comma-separate for several)
```

Endpoints: `POST /transfers`, `POST /payments` (idempotency-key header), `POST /payments/:id/refunds`, `POST /payments/:id/chargebacks`, `POST /fx`, `GET /fx`, `GET /accounts`, `GET /ledger`, `GET /payments`, `GET /__logs`, `POST /__reset`, and per-user reads `GET /accounts/:id`, `GET /accounts/:id/transactions`.

`POST /fx` converts an integer minor-unit amount at `rate_numerator/rate_denominator` (target major units per source major unit) using ISO 4217 exponents and the stated rounding (default half-even). `POST /payments/:id/chargebacks` records a dispute (`open`, `lost` or `won`) with a `dispute_id`.

Users: the `x-user` header names the caller (`alice` owns `acc_1`, `bob` owns `acc_2`). Requests without `x-user` act as the operator, a demo simplification so the money scenarios stay short. The `idor` bug drops the owner check on account reads and transfers.

## Gate: run QA-Core Proof clean and with each bug
```bash
PROOF_CLI=/path/to/qa-core-proof/dist/cli.js node ../gate.mjs fin
```

| BUGS | Verdict | Failed checks | Expected | Gate |
|---|---|---|---|---|
| (none) | PASS (exit 0) | - | all PASS | yes |
| unbalanced-ledger | FAIL (exit 1) | fin.ledger-balanced | fin.ledger-balanced | yes |
| double-charge | FAIL (exit 1) | fin.no-double-charge | fin.no-double-charge | yes |
| float-rounding | FAIL (exit 1) | fin.balance-matches-ledger | fin.balance-matches-ledger | yes |
| over-refund | FAIL (exit 1) | fin.refund-within-capture | fin.refund-within-capture | yes |
| pan-in-logs | FAIL (exit 1) | fin.no-card-data-exposed | fin.no-card-data-exposed | yes |
| idor | FAIL (exit 1) | fin.no-cross-account-access | fin.no-cross-account-access | yes |
| fx-truncate | FAIL (exit 1) | fin.fx-rounding | fin.fx-rounding | yes |
| double-chargeback | FAIL (exit 1) | fin.chargeback-consistent | fin.chargeback-consistent | yes |

Each bug is caught by exactly its own check. Measured with `node gate.mjs fin 1`: clean PASS, and all 8 planted bugs FAIL on the expected check. `fin.no-card-data-exposed` is a card-data hygiene signal, not a PCI DSS assessment.
