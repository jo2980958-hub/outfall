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
import { sql } from '@forge/sql';
import { statusOf } from '../permits/status.js';
import { SNAPSHOT } from '../permits/snapshot-chunks.js';
import * as clerk from '../clerk/clerk.js';
import { hasPermissions } from '../jira/permissions.js';
import { ownedFieldIds } from '../jira/fields.js';
import { handler } from '../src/index.js';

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
  users: async () => {
    const all = await jira('GET', route`/rest/api/3/users/search?maxResults=50`);
    const humans = all.filter((u) => u.accountType === 'atlassian' && u.active);
    return Promise.all(humans.map(async (u) => ({ accountId: u.accountId, name: u.displayName, admin: await hasPermissions(u.accountId, { global: ['ADMINISTER'] }) })));
  },
  fields: async (q) => {
    const ids = await ownedFieldIds();
    const out = { ids };
    if (q.key) {
      const i = await jira('GET', route`/rest/api/3/issue/${q.key}?fields=${[ids.months, ids.epa].filter(Boolean).join(',')}`);
      out.values = i.fields;
    }
    return out;
  },
  // call a UI resolver exactly as the page does: { call, payload, account, issueKey }
  resolver: async (q, b) => handler({ call: { functionKey: b.call, payload: b.payload || {} }, context: { accountId: b.account, extension: b.issueKey ? { issue: { key: b.issueKey } } : {} } }),
  // reset a tracked permit for another demo run: project to trash, imported months removed
  purge: async (q) => {
    // permanently delete a project already in the trash (dev site only)
    try { await jira('DELETE', route`/rest/api/3/project/${q.key}?enableUndo=false`); return { ok: true }; } catch (e) { return { ok: false, error: String(e).slice(0, 300) }; }
  },
  untrack: async (q) => {
    const t = (await sql.prepare('SELECT * FROM tracked WHERE npdes = ?').bindParams(q.npdes).execute()).rows[0];
    let deleted = null;
    if (t) {
      try { await jira('DELETE', route`/rest/api/3/project/${t.project_key}?enableUndo=false`); deleted = t.project_key; } catch (e) { deleted = String(e).slice(0, 200); }
    }
    await sql.prepare('DELETE FROM tracked WHERE npdes = ?').bindParams(q.npdes).execute();
    await sql.prepare("DELETE FROM dmr_value WHERE npdes = ? AND source = 'import'").bindParams(q.npdes).execute();
    const s = statusOf(await loadPermit(q.npdes), SNAPSHOT.through);
    await sql.prepare('REPLACE INTO permit_status (npdes,as_of,months_to_flag,driver_limit,driver_name,driver_outfall,epa_last_flag,epa_last_q,updated_ms) VALUES (?,?,?,?,?,?,?,?,?)')
      .bindParams(s.npdes, s.asOf, s.monthsToFlag, s.driverLimit, s.driverName, s.driverOutfall, s.epaLastFlag, s.epaLastQuarter, Date.now()).execute();
    return { deleted, status: s };
  },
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
