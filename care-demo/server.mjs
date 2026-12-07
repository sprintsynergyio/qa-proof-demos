// care-demo: a tiny patient-records API with planted bugs for CareProof.
// Synthetic patients only, returned as FHIR-shaped Patient, Observation and AuditEvent resources.
// This is a test target for engineering checks, not a compliance tool and not a FHIR conformance suite.
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 4030);
const BUGS = new Set((process.env.BUGS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const KNOWN = ['cross-patient', 'phi-in-logs', 'unaudited-read', 'fhir-search-leak'];
for (const b of BUGS) if (!KNOWN.includes(b)) throw new Error(`Unknown bug "${b}". Known: ${KNOWN.join(', ')}`);

// Callers (x-user header): patients see only their own record; a clinician sees patients in their care.
const USERS = { ana: { patient: 'p_1' }, ben: { patient: 'p_2' }, dr_lee: { careOf: ['p_1'] } };

let state;
function reset() {
  state = {
    patients: {
      p_1: { id: 'p_1', name: 'Ana Synthetic', mrn: 'MRN-SYN-0001', dob: '1980-02-29', notes: [] },
      p_2: { id: 'p_2', name: 'Ben Synthetic', mrn: 'MRN-SYN-0002', dob: '1975-07-04', notes: [] },
    },
    observations: {
      p_1: [{ code: 'heart-rate', value: 72, unit: '/min' }],
      p_2: [{ code: 'heart-rate', value: 64, unit: '/min' }],
    },
    audit: [],
    logs: [],
  };
}
const relationship = (user, pid) => {
  const u = USERS[user];
  if (!u) return false;
  return u.patient === pid || (u.careOf ?? []).includes(pid);
};
const canAccess = (user, pid) => {
  // BUG cross-patient: any known caller may open any record. Search does not use this flag.
  if (BUGS.has('cross-patient') && USERS[user]) return true;
  return relationship(user, pid);
};
const visibleIds = (user) => {
  // BUG fhir-search-leak: search returns every patient, not only the caller's.
  if (BUGS.has('fhir-search-leak')) return Object.keys(state.patients);
  return Object.keys(state.patients).filter((pid) => relationship(user, pid));
};
const patientResource = (p) => ({
  resourceType: 'Patient',
  id: p.id,
  identifier: [{ system: 'http://synthetic.example/mrn', value: p.mrn }],
  name: [{ use: 'official', text: p.name, family: 'Synthetic', given: [p.name.split(' ')[0]] }],
  birthDate: p.dob,
  gender: p.id === 'p_1' ? 'female' : 'male',
});
const observationResource = (pid, obs, n) => ({
  resourceType: 'Observation',
  id: `obs-${pid}-${n}`,
  status: 'final',
  code: { text: obs.code },
  subject: { reference: `Patient/${pid}` },
  valueQuantity: { value: obs.value, unit: obs.unit },
});
const auditEvent = (e) => ({
  resourceType: 'AuditEvent',
  type: { code: 'rest' },
  action: e.action === 'write' ? 'C' : 'R',
  recorded: e.at,
  agent: [{ who: { identifier: { value: e.actor } }, requestor: true }],
  entity: [{ what: { reference: `Patient/${e.path.split('/')[2]}` }, detail: [{ type: 'request-path', valueString: e.path }] }],
  outcome: '0',
});
const audit = (path, actor, action) => state.audit.push({ at: new Date().toISOString(), path, actor, action });
const log = (line) => state.logs.push(`${new Date().toISOString()} ${line}`);
// BUG phi-in-logs: the request log names the patient instead of using the record id only.
const who = (p) => (BUGS.has('phi-in-logs') ? `${p.name} (${p.mrn}, dob ${p.dob})` : p.id);

function route(method, path, user, body) {
  if (method === 'POST' && path === '/__reset') return reset(), [204];
  if (method === 'GET' && path === '/audit') return [200, { events: state.audit }];
  if (method === 'GET' && path === '/fhir/AuditEvent') return [200, { resourceType: 'Bundle', type: 'searchset', entry: state.audit.map((e) => ({ resource: auditEvent(e) })) }];
  if (method === 'GET' && path === '/fhir/Patient') {
    return [200, { resourceType: 'Bundle', type: 'searchset', entry: visibleIds(user).map((pid) => ({ resource: patientResource(state.patients[pid]) })) }];
  }
  if (method === 'GET' && path === '/__logs') return [200, { lines: state.logs }];
  const m = path.match(/^\/patients\/([^/]+)(\/observations|\/notes)?$/);
  if (!m) return [404, { error: 'not found' }];
  const [, pid, sub] = m;
  const p = state.patients[pid];
  if (!p || !canAccess(user, pid)) {
    log(`denied ${method} ${path} user=${user ?? '-'}`);
    return [404, { error: 'patient not found' }];
  }
  if (method === 'GET' && !sub) {
    audit(path, user, 'read');
    log(`read record ${who(p)} user=${user}`);
    return [200, patientResource(p)];
  }
  if (method === 'GET' && sub === '/observations') {
    // BUG unaudited-read: observation reads skip the audit trail.
    if (!BUGS.has('unaudited-read')) audit(path, user, 'read');
    log(`read observations ${who(p)} user=${user}`);
    return [200, { resourceType: 'Bundle', type: 'searchset', entry: state.observations[pid].map((obs, n) => ({ resource: observationResource(pid, obs, n) })) }];
  }
  if (method === 'POST' && sub === '/notes') {
    if (typeof body.text !== 'string' || !body.text) return [422, { error: 'text is required' }];
    const note = { by: user, text: body.text };
    p.notes.push(note);
    audit(path, user, 'write');
    log(`note added ${who(p)} user=${user}`);
    return [201, note];
  }
  return [405, { error: 'method not allowed' }];
}

reset();
createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    let body = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: 'invalid JSON' }));
    }
    const [status, out] = route(req.method, new URL(req.url, 'http://x').pathname, req.headers['x-user'], body);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(out === undefined ? '' : JSON.stringify(out));
  });
}).listen(PORT, '127.0.0.1', () => console.log(`care-demo on http://127.0.0.1:${PORT} bugs=[${[...BUGS].join(',')}]`));
