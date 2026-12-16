// Development-only web trigger: drives resolvers headlessly while building. Not in the
// production manifest (removed before submission).
import { seedProgress, startSeed } from '../permits/seed.js';
import { loadPermit, boardRows } from '../permits/store.js';

const json = (o, status = 200) => ({ statusCode: status, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(o) });

export const OPS = {
  progress: () => seedProgress(),
  seed: (q) => startSeed({ force: q.force === '1' }),
  permit: (q) => loadPermit(q.npdes),
  board: async () => (await boardRows()).slice(0, 5),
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
