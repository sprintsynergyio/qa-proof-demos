# care-demo

In-memory patient-records API (port 4030) with 4 planted bugs for CareProof. Plain Node 22, no dependencies, **synthetic patients only** ("Ana Synthetic", "Ben Synthetic", made-up MRNs). Records are FHIR-shaped Patient, Observation and AuditEvent resources. It is a test target for engineering checks on access control, logging and audit trails. It is not a HIPAA assessment and not a clinical FHIR conformance check.

```bash
node server.mjs                       # clean
BUGS=cross-patient node server.mjs    # one planted bug (comma-separate for several)
```

Endpoints: `GET /patients/:id` (FHIR Patient), `GET /patients/:id/observations` (FHIR Observation Bundle), `POST /patients/:id/notes`, `GET /fhir/Patient` (searchset Bundle for the caller), `GET /fhir/AuditEvent` (AuditEvent Bundle), `GET /audit` (the same events as `{ path, actor }`), `GET /__logs`, `POST /__reset`.

Callers: the `x-user` header names the caller. `ana` (patient `p_1`) and `ben` (patient `p_2`) see only their own record; `dr_lee` is a clinician caring for `p_1` only. Denied requests get 404 so record ids are not confirmed.

| Bug flag | Planted bug | Check that must FAIL |
|---|---|---|
| `cross-patient` | the care-relationship check is skipped, so any caller can read or write any record | `care.no-cross-patient-access` |
| `phi-in-logs` | the request log names the patient (name, MRN, date of birth) instead of the record id | `care.no-patient-data-in-logs` |
| `unaudited-read` | observation reads are not written to the audit trail | `care.access-audited` |
| `fhir-search-leak` | `GET /fhir/Patient` returns every patient, not only the caller's | `care.fhir-bundle-scoped` |

## Gate: run QA-Core Proof clean and with each bug
```bash
PROOF_CLI=/path/to/qa-core-proof/dist/cli.js node ../gate.mjs care 3
```

| BUGS | Verdict | Failed checks | Expected | Gate |
|---|---|---|---|---|
| (none) | PASS (exit 0) | - | all PASS | yes |
| cross-patient | FAIL (exit 1) | care.no-cross-patient-access | care.no-cross-patient-access | yes |
| phi-in-logs | FAIL (exit 1) | care.no-patient-data-in-logs | care.no-patient-data-in-logs | yes |
| unaudited-read | FAIL (exit 1) | care.access-audited | care.access-audited | yes |
| fhir-search-leak | FAIL (exit 1) | care.fhir-bundle-scoped | care.fhir-bundle-scoped | yes |

Measured with `node gate.mjs care 1`: clean PASS, and all 4 planted bugs FAIL on the expected check. `care.access-audited` reads the FHIR AuditEvent Bundle through `state:` mapping.
