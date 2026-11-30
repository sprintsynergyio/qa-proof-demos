# care-demo (experimental)

In-memory patient-records API (port 4030) with 3 planted bugs for CareProof, the experimental `care` pack. Plain Node 22, no dependencies, **synthetic patients only** ("Ana Synthetic", "Ben Synthetic", made-up MRNs). It is a test target for engineering checks on access control, logging and audit trails. It is not a HIPAA assessment and makes no compliance claim.

```bash
node server.mjs                       # clean
BUGS=cross-patient node server.mjs    # one planted bug (comma-separate for several)
```

Endpoints: `GET /patients/:id`, `GET /patients/:id/observations`, `POST /patients/:id/notes`, `GET /audit` (audit trail), `GET /__logs` (simulated app log), `POST /__reset`.

Callers: the `x-user` header names the caller. `ana` (patient `p_1`) and `ben` (patient `p_2`) see only their own record; `dr_lee` is a clinician caring for `p_1` only. Denied requests get 404 so record ids are not confirmed.

| Bug flag | Planted bug | Check that must FAIL |
|---|---|---|
| `cross-patient` | the care-relationship check is skipped, so any caller can read or write any record | `care.no-cross-patient-access` |
| `phi-in-logs` | the request log names the patient (name, MRN, date of birth) instead of the record id | `care.no-patient-data-in-logs` |
| `unaudited-read` | observation reads are not written to the audit trail | `care.access-audited` |

## Gate: run QA-Core Proof clean and with each bug
```bash
PROOF_CLI=/path/to/qa-core-proof/dist/cli.js node ../gate.mjs care 3
```

| BUGS | Verdict | Failed checks | Expected | Gate |
|---|---|---|---|---|
| (none) | PASS (exit 0) | - | all PASS | yes (3/3) |
| cross-patient | FAIL (exit 1) | care.no-cross-patient-access | care.no-cross-patient-access | yes (3/3) |
| phi-in-logs | FAIL (exit 1) | care.no-patient-data-in-logs | care.no-patient-data-in-logs | yes (3/3) |
| unaudited-read | FAIL (exit 1) | care.access-audited | care.access-audited | yes (3/3) |

Each bug is caught by exactly its own check; the clean run passes all 3 checks with every injected fault detected (6 of 6).
