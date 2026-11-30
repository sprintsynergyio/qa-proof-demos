# qa-proof-demos

Small demo apps with **planted bugs** for [qa-core-proof](https://github.com/sprintsynergyio/qa-core-proof). Each app runs locally and has a `BUGS` switch, so the same app can be run clean (expect PASS) or with each bug on (expect the matching check to FAIL).

| App | Port | Pack | Status |
|---|---|---|---|
| [`fin-demo`](fin-demo) | 4010 | FinProof (`fin`) | clean PASS, 6 of 6 planted bugs caught |
| [`shop-demo`](shop-demo) | 4020 | ShopProof (`shop`) | clean PASS, 7 of 7 planted bugs caught |

Each planted bug is caught by exactly its own check. Run the gate with `PROOF_CLI=/path/to/qa-core-proof/dist/cli.js node gate.mjs all 3`.

All data is synthetic. Test card numbers only (e.g. 4111 1111 1111 1111). No real customer data, ever.

Copyright (c) 2026 SprintSynergy.
