// Development-only web trigger: drives resolvers headlessly while building. Not in the
// production manifest (removed before submission).
import { seedProgress, startSeed } from '../permits/seed.js';
import { loadPermit, boardRows } from '../permits/store.js';
import { route } from '@forge/api';
import { trackPermit } from '../tracking/track-permit.js';
import { addReport } from '../reports/add-report.js';
import { issueItem, setCause, packetDownload } from '../tracking/issue-item.js';
import { signoffGuard } from '../guard/signoff-guard.js';
import { jira, search } from '../jira/jira-rest.js';
import { syncGraph } from '../graph/connector.js';
import * as clerk from '../clerk/clerk.js';

const json = (o, status = 200) => ({ statusCode: status, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(o) });

export const OPS = {
  progress: () => seedProgress(),
  seed: (q) => startSeed({ force: q.force === '1' }),
  permit: (q) => loadPermit(q.npdes),
  board: async () => (await boardRows()).slice(0, 5),
  track: (q) => trackPermit(q.npdes, q.account, (q.list || '').split(',').filter(Boolean)),
  report: (q) => addReport(q.npdes, null, q.account),
  item: (q) => issueItem(q.key),
  guard: (q) => signoffGuard({ issue: { key: q.key } }),
  cause: (q) => setCause(q.key, q.cause, q.account),
  packet: async (q) => (await packetDownload(q.key))?.html?.slice(0, 3000),
  jql: (q) => search(q.jql, ['summary', 'status'], ['outfall.item']).then((r) => r.map((i) => [i.key, i.fields.summary, i.fields.status?.name])),
  transitions: (q) => jira('GET', route`/rest/api/3/issue/${q.key}/transitions`),
  transition: async (q) => {
    try { await jira('POST', route`/rest/api/3/issue/${q.key}/transitions`, { transition: { id: q.id } }); return { ok: true }; }
    catch (e) { return { ok: false, error: String(e).slice(0, 600) }; }
  },
  clerk: (q, b) => clerk[q.fn](b),
  graph: () => syncGraph(),
};

export async function opsTrigger(req) {
  const q = Object.fromEntries(Object.entries(req.queryParameters || {}).map(([k, v]) => [k, v[0]]));
  try {
    const op = OPS[q.op];
    if (!op) return json({ ops: Object.keys(OPS) });
    let body;
    try { body = req.body ? JSON.parse(req.body) : {}; } catch { body = {}; }
    return json(await op(q, body));
  } catch (e) {
    return json({ error: String(e), stack: String(e.stack || '').slice(0, 1200) }, 500);
  }
}
