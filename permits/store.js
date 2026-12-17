// Read permits back out of Forge SQL in the same shape the snapshot uses, so the engine (on the
// server or in the browser) sees one format.
import { sql } from '@forge/sql';
import { migrate } from './schema.js';

/**
 * @param {string} npdes
 * @returns {Promise<any | null>} bundle-shaped permit with limits, values, quarters, enforcement
 */
export async function loadPermit(npdes) {
  // report_value arrived in a later migration: an upgraded install may not have run it yet
  await migrate();
  const p = (await sql.prepare('SELECT * FROM permit WHERE npdes = ?').bindParams(npdes).execute()).rows[0];
  if (!p) return null;
  const limits = (await sql.prepare('SELECT * FROM limit_def WHERE npdes = ? ORDER BY ord').bindParams(npdes).execute()).rows;
  const vals = (await sql.prepare('SELECT * FROM dmr_value WHERE npdes = ? ORDER BY month').bindParams(npdes).execute()).rows;
  const reported = (await sql.prepare('SELECT * FROM report_value WHERE npdes = ? ORDER BY month').bindParams(npdes).execute()).rows;
  const quarters = (await sql.prepare('SELECT yq, hlrnc, nume90 FROM epa_quarter WHERE npdes = ? ORDER BY yq').bindParams(npdes).execute()).rows;
  const enf = (await sql.prepare('SELECT * FROM enforcement WHERE npdes = ?').bindParams(npdes).execute()).rows;
  const index = new Map(limits.map((l, i) => [l.id, i]));
  const num = (v) => (v === null || v === undefined ? null : Number(v));
  return {
    npdes: p.npdes, state: p.state, name: p.name, city: p.city, facilityType: p.facility_type,
    major: Boolean(Number(p.major)), permitStatus: p.permit_status, water: p.water, full: Boolean(Number(p.full_limits)),
    limits: limits.map((l) => ({
      id: l.id, outfall: l.outfall, parameter: l.parameter, name: l.name, location: l.location, statBase: l.stat_base,
      statDesc: l.stat_desc, monthlyAvg: Boolean(Number(l.monthly_avg)), qualifier: l.qualifier, limit: Number(l.limit_std),
      unit: l.unit, group: l.grp || '',
    })),
    values: vals.filter((v) => index.has(v.limit_id)).map((v) => [index.get(v.limit_id), v.month, num(v.value_std), v.nodi || '',
      v.violation || '', v.rnc || '', v.received || '', num(v.limit_std), v.qualifier || '', v.unit || '', v.source]),
    // every value an added month's report carried, one per limit and unit, in the same shape
    reported: reported.filter((v) => index.has(v.limit_id)).map((v) => [index.get(v.limit_id), v.month, num(v.value_std), v.nodi || '',
      '', '', '', num(v.limit_std), v.qualifier || '', v.unit || '', 'import']),
    quarters: quarters.map((q) => [q.yq, q.hlrnc, Number(q.nume90)]),
    enforcement: enf.map((e) => [e.settled, e.kind, e.agency, Number(e.fed_penalty) || 0, Number(e.state_penalty) || 0, e.enf_id])
      .sort((a, b) => (a[0].slice(-4) + a[0]).localeCompare(b[0].slice(-4) + b[0])),
  };
}

/** Every permit's headline status, worst first. */
export async function boardRows() {
  const r = await sql.executeRaw(`SELECT s.*, p.name, p.city, p.state, p.facility_type, p.major, t.project_key
    FROM permit_status s JOIN permit p ON p.npdes = s.npdes LEFT JOIN tracked t ON t.npdes = s.npdes
    ORDER BY s.months_to_flag ASC, s.npdes ASC`);
  return r.rows.map((x) => ({
    npdes: x.npdes, name: x.name, city: x.city, state: x.state, facilityType: x.facility_type, major: Boolean(Number(x.major)),
    asOf: x.as_of, monthsToFlag: Number(x.months_to_flag), driverName: x.driver_name, driverOutfall: x.driver_outfall,
    epaLastFlag: x.epa_last_flag, epaLastQuarter: x.epa_last_q, projectKey: x.project_key || null,
    ceiling: x.ceiling ? JSON.parse(x.ceiling) : null,
  }));
}
