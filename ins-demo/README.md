# ins-demo

In-memory policy, claim and payout API (port 4040) with 3 planted bugs for InsProof. Plain Node 22, no dependencies, synthetic data only. It checks that recorded amounts agree. It is not an insurance regulatory assessment.

```bash
node server.mjs                              # clean
BUGS=deductible-twice node server.mjs        # one planted bug (comma-separate for several)
```

Endpoints: `POST /policies`, `POST /policies/:id/claims`, `POST /claims/:id/payout`, `GET /policies`, `GET /claims`, `GET /payouts`, `POST /__reset`.

Written premium is the sum of coverage premiums, minus `discount_minor`, plus `fee_minor`, plus tax. Tax is `tax_bps` of (coverages − discount), half-up. Installments split that premium; any remainder is on the last installment. An approved claim is `min(limit, max(0, incurred − deductible))`. A claim that approves 0 is `denied` and cannot be paid.

| Bug flag | Planted bug | Check that must FAIL |
|---|---|---|
| `premium-before-discount` | the written premium (and its installments) do not subtract the discount | `ins.premium-consistent` |
| `deductible-twice` | the deductible is subtracted twice from the incurred amount | `ins.claim-consistent` |
| `double-payout` | paying a claim records the approved amount twice | `ins.payout-matches-claim` |

## Gate

```bash
PROOF_CLI=/path/to/qa-core-proof/dist/cli.js node ../gate.mjs ins
```

| BUGS | Verdict | Failed checks | Expected | Gate |
|---|---|---|---|---|
| (none) | PASS (exit 0) | - | all PASS | yes |
| premium-before-discount | FAIL (exit 1) | ins.premium-consistent | ins.premium-consistent | yes |
| deductible-twice | FAIL (exit 1) | ins.claim-consistent | ins.claim-consistent | yes |
| double-payout | FAIL (exit 1) | ins.payout-matches-claim | ins.payout-matches-claim | yes |

Measured with `node gate.mjs ins 1`: clean PASS, and each of the 3 planted bugs FAIL on exactly its check.
