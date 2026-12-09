# qa-proof-demos

Small demo apps with **planted bugs** for [qa-core-proof](https://github.com/sprintsynergyio/qa-core-proof). Each app runs locally and has a `BUGS` switch, so the same app can be run clean (expect PASS) or with each bug on (expect the matching check to FAIL).

| App | Port | Pack | Status |
|---|---|---|---|
| [`fin-demo`](fin-demo) | 4010 | FinProof (`fin`) | clean PASS, 8 of 8 planted bugs caught |
| [`shop-demo`](shop-demo) | 4020 | ShopProof (`shop`) | clean PASS, 10 of 10 planted bugs caught |
| [`care-demo`](care-demo) | 4030 | CareProof (`care`) | clean PASS, 4 of 4 planted bugs caught |
| [`ins-demo`](ins-demo) | 4040 | InsProof (`ins`) | clean PASS, 3 of 3 planted bugs caught |

Each planted bug is caught by exactly its own check. Run the gate with `PROOF_CLI=/path/to/qa-core-proof/dist/cli.js node gate.mjs all 3`.

InsProof compares recorded premium, claim and payout amounts. It is not an insurance regulatory assessment.

CareProof checks access control, logging and audit trails on synthetic patients, including FHIR-shaped Patient, Observation and AuditEvent resources. It is not a HIPAA assessment and not a clinical FHIR conformance check.

All data is synthetic. Synthetic patients and test card numbers only (e.g. 4111 1111 1111 1111). No real customer data, ever.

Copyright (c) 2026 SprintSynergy.
