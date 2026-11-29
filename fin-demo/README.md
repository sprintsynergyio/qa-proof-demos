# fin-demo

In-memory wallet and payments API (port 4010) with 6 planted bugs for FinProof. Plain Node 22, no dependencies, synthetic data only (test card 4111 1111 1111 1111).

```bash
node server.mjs                       # clean
BUGS=double-charge node server.mjs    # one planted bug (comma-separate for several)
```

Endpoints: `POST /transfers`, `POST /payments` (idempotency-key header), `POST /payments/:id/refunds`, `GET /accounts`, `GET /ledger`, `GET /payments`, `GET /__logs`, `POST /__reset`, and per-user reads `GET /accounts/:id`, `GET /accounts/:id/transactions`.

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

Each bug is caught by exactly its own check; the clean run passes all 7 checks with every injected fault detected. `fin.no-card-data-exposed` is a card-data hygiene signal, not a PCI DSS assessment.
