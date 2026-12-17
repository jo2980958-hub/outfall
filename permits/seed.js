// First-run load of the bundled EPA snapshot into Forge SQL, chunk by chunk through a queue.
// Chunk 0 (the casebook) goes first so the strip is usable in a second or two; the rest load in
// three lanes. Every chunk is idempotent (REPLACE INTO) and a failed chunk re-queues itself with
// backoff. Events carry a run id so deliveries from an earlier run are dropped.
import { sql } from '@forge/sql';
import { Queue } from '@forge/events';
import { publishGlobal } from '@forge/realtime';
import { CHUNKS, SNAPSHOT } from './snapshot-chunks.js';
import { migrate } from './schema.js';
import { batches } from './sql-text.js';
import { latestMonth, statusOf } from './status.js';
import { statusRow, STATUS_COLUMNS, writeStatus } from './status-store.js';
import { loadPermit } from './store.js';

export const SEED_CHANNEL = 'outfall-seed';
const LANES = 3;
const queue = new Queue({ key: 'outfall-seed' });

/** @param {any} p */
function permitRows(p) {
  const limits = p.limits.map((l, i) => [l.id, p.npdes, i, l.outfall, l.parameter, l.name, l.location, l.statBase, l.statDesc,
    l.monthlyAvg ? 1 : 0, l.qualifier, l.limit, l.unit, l.group]);
  const values = p.values.map((v) => [p.limits[v[0]].id, v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9] || p.limits[v[0]].unit, 'snapshot', p.npdes]);
  const quarters = (p.quarters || []).map((q) => [p.npdes, q[0], (q[1] || '').trim(), q[2]]);
  const enf = (p.enforcement || []).map((e) => [p.npdes, e[5], e[0], e[1], e[2], e[3], e[4]]);
  return { limits, values, quarters, enf };
}

/** @param {number} n */
async function loadChunk(n) {
  const chunk = CHUNKS[n];
  let rows = 0;
  const permits = [];
  const statuses = [];
  const limits = [];
  const values = [];
  const quarters = [];
  const enf = [];
  for (const p of chunk.permits) {
    permits.push([p.npdes, p.state, p.name, p.city, p.facilityType, p.major ? 1 : 0, p.permitStatus, p.water, p.full ? 1 : 0]);
    const r = permitRows(p);
    limits.push(...r.limits); values.push(...r.values); quarters.push(...r.quarters); enf.push(...r.enf);
    const s = statusOf(p, SNAPSHOT.through);
    statuses.push(statusRow(s));
  }
  const statements = [
    ...batches('REPLACE INTO permit (npdes,state,name,city,facility_type,major,permit_status,water,full_limits) VALUES', permits),
    ...batches('REPLACE INTO limit_def (id,npdes,ord,outfall,parameter,name,location,stat_base,stat_desc,monthly_avg,qualifier,limit_std,unit,grp) VALUES', limits),
    ...batches('REPLACE INTO dmr_value (limit_id,month,value_std,nodi,violation,rnc,received,limit_std,qualifier,unit,source,npdes) VALUES', values),
    ...batches('REPLACE INTO epa_quarter (npdes,yq,hlrnc,nume90) VALUES', quarters),
    ...batches('REPLACE INTO enforcement (npdes,enf_id,settled,kind,agency,fed_penalty,state_penalty) VALUES', enf),
    ...batches(`REPLACE INTO permit_status ${STATUS_COLUMNS} VALUES`, statuses),
  ];
  for (const s of statements) await sql.executeRaw(s);
  // a permit with a month added on top of the snapshot keeps its status as of that latest month,
  // not the snapshot's, so the board, the Graph and the work items agree after a reload
  const ids = chunk.permits.map((p) => p.npdes);
  const added = ids.length
    ? (await sql.prepare(`SELECT DISTINCT npdes FROM dmr_value WHERE source = 'import' AND npdes IN (${ids.map(() => '?').join(',')})`).bindParams(...ids).execute()).rows
    : [];
  for (const { npdes } of added) {
    const p = await loadPermit(npdes);
    if (p) await writeStatus(statusOf(p, latestMonth(p)));
  }
  rows = permits.length + limits.length + values.length + quarters.length + enf.length;
  await sql.prepare('REPLACE INTO seed_job (chunk_no, status, rows_loaded, finished_ms) VALUES (?, ?, ?, ?)')
    .bindParams(n, 'done', rows, Date.now()).execute();
  return rows;
}

/** Progress of the current load, as the page shows it. */
export async function seedProgress() {
  await migrate();
  const run = (await sql.executeRaw('SELECT run_ms, total FROM seed_run WHERE id = 1')).rows[0];
  if (!run) return { state: 'empty', done: 0, total: SNAPSHOT.chunks, through: SNAPSHOT.through, permits: SNAPSHOT.permits };
  const done = (await sql.executeRaw(`SELECT COUNT(*) AS n FROM seed_job WHERE status = 'done'`)).rows[0];
  const c0 = (await sql.executeRaw('SELECT status FROM seed_job WHERE chunk_no = 0')).rows[0];
  const n = Number(done.n);
  return {
    state: n >= SNAPSHOT.chunks ? 'loaded' : 'loading',
    done: n,
    total: SNAPSHOT.chunks,
    casebookReady: c0?.status === 'done',
    through: SNAPSHOT.through,
    permits: SNAPSHOT.permits,
    run: Number(run.run_ms),
  };
}

/**
 * Start (or restart) the load. Safe to call twice: a second call while loading returns progress.
 * @param {{ force?: boolean }} [opts]
 */
export async function startSeed(opts = {}) {
  await migrate();
  const p = await seedProgress();
  if (!opts.force && p.state !== 'empty') return p;
  const run = Date.now();
  await sql.executeRaw('DELETE FROM seed_job');
  await sql.prepare('REPLACE INTO seed_run (id, run_ms, total) VALUES (1, ?, ?)').bindParams(run, SNAPSHOT.chunks).execute();
  await queue.push({ body: { chunk: 0, run } });
  return seedProgress();
}

/** Queue consumer: load one chunk, report progress, chain the next chunk in this lane. */
export async function seedConsumer(event) {
  const { chunk, run, tries = 0 } = event.body;
  const cur = (await sql.executeRaw('SELECT run_ms FROM seed_run WHERE id = 1')).rows[0];
  if (!cur || Number(cur.run_ms) !== Number(run)) return; // a delivery from an earlier run
  try {
    await loadChunk(chunk);
  } catch (e) {
    console.log(`seed chunk ${chunk} failed (try ${tries + 1}): ${e}`);
    if (tries < 8) await queue.push({ body: { chunk, run, tries: tries + 1 }, delayInSeconds: Math.min(60, 2 ** tries) });
    return;
  }
  try {
    await publishGlobal(SEED_CHANNEL, JSON.stringify(await seedProgress()));
  } catch (e) {
    console.log(`realtime publish failed: ${e}`);
  }
  if (chunk === 0) {
    const next = [];
    for (let k = 1; k <= LANES && k < SNAPSHOT.chunks; k++) next.push({ body: { chunk: k, run } });
    if (next.length) await queue.push(next);
  } else if (chunk + LANES < SNAPSHOT.chunks) {
    await queue.push({ body: { chunk: chunk + LANES, run } });
  }
}
