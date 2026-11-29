# qa-proof-demos

Small demo apps with **planted bugs** for [qa-core-proof](https://github.com/sprintsynergyio/qa-core-proof). Each app runs locally and has a `BUGS` switch, so the same app can be run clean (expect PASS) or with each bug on (expect the matching check to FAIL).

| App | Port | Pack | Status |
|---|---|---|---|
| [`fin-demo`](fin-demo) | 4010 | FinProof (`fin`) | ready: clean PASS, 5 of 5 bugs caught |
| `shop-demo` | 4020 | ShopProof (`shop`) | planned Wed |

All data is synthetic. Test card numbers only (e.g. 4111 1111 1111 1111). No real customer data, ever.

Copyright (c) 2026 SprintSynergy.
