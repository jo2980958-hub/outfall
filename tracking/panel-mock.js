// The work-item panels outside Jira (vite --mode mock): Spring Creek's real September 2026 report,
// assessed with the 24-hour list the judge path ticks (fecal coliform), held as one month's items
// in memory. Saves run the same checks and the same sign-off rules as the resolvers.
import { assessReport } from '../reports/assess.js';
import { monthRows, packetData, packetHtml } from '../guard/packet.js';
import { blockerList, decide } from '../guard/signoff-rules.js';
import { CAUSES, checkCause, checkNote, check24hRecord } from '../guard/record-checks.js';
import { buildSeries, permitStatus } from '../engine/permit.js';
import { engineInputs } from '../permits/from-bundle.js';
import { pollutantName } from '../strip/words.js';
import { monthIndex, monthLabel } from '../engine/calendar.js';
import { outfallSummary } from './outfall-view.js';

const NPDES = 'PA0026239';
const PREFIX = 'PA26239';
const LIST_24H = ['74055'];

/**
 * @param {Map<string, any>} permits bundled permits by NPDES id
 * @param {Record<string, any>} reports bundled next reports
 * @param {string} variant report | report-signed | over | 24h | outfall
 */
export function panelMock(permits, reports, variant) {
  const permit = permits.get(NPDES);
  const r = reports[NPDES];
  const rows = r.rows.map((v) => ({ limitId: r.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8], unit: v[9] }));
  const a = assessReport(permit, rows, LIST_24H);
  const month = a.month;
  const indexOf = new Map(permit.limits.map((l, i) => [l.id, i]));
  const after = { ...permit, values: [...permit.values, ...r.rows.map((v) => [indexOf.get(r.limits[v[0]]), ...v.slice(1)])] };
  const values = monthRows(after, month);
  const today = new Date().toISOString().slice(0, 10);
  const label = monthLabel(monthIndex(month));
  const signed = variant === 'report-signed';

  // one month's items, keyed as Jira would number them in a new project
  let n = 2;
  const report = { key: `${PREFIX}-${n++}`, kind: 'report' };
  const items = [];
  for (const g of a.groups) {
    items.push({ key: `${PREFIX}-${n++}`, kind: 'over', outfall: g.outfall, parameter: g.parameter, cause: '', note: '', causeBy: '', causeAt: '', done: false });
    if (g.needs24h) items.push({ key: `${PREFIX}-${n++}`, kind: '24h', outfall: g.outfall, parameter: g.parameter, phonedOn: '', writtenOn: '', reference: '', recordBy: '', done: false });
  }
  if (signed) {
    for (const i of items) {
      if (i.kind === 'over') Object.assign(i, { cause: 'Treatment upset', note: 'Clarifier upset after storm flow', causeBy: 'Janet O', causeAt: '2026-10-06' });
      else Object.assign(i, { phonedOn: '2026-09-15', writtenOn: '2026-09-19', reference: 'DEP call log 4471', recordBy: 'Janet O', done: true });
    }
  }
  const byKey = new Map(items.map((i) => [i.key, i]));

  const view = (i) => {
    const name = values.find((v) => v.outfall === i.outfall && v.parameter === i.parameter)?.name || '';
    const vs = values.filter((v) => v.outfall === i.outfall && v.parameter === i.parameter && v.over)
      .filter((v) => i.kind !== '24h' || /max/i.test(v.stat))
      .map((v) => ({ stat: v.stat, value: v.value, limit: v.limit, qualifier: v.qualifier, unit: v.unit, pct: Math.round(v.pct) }));
    const summary = i.kind === 'over' ? `Over the limit · ${name} · outfall ${i.outfall} · ${label}` : `24-hour report · ${name} maximum · outfall ${i.outfall} · ${label}`;
    return { ...i, name, values: vs, summary, status: i.done ? 'Done' : 'To Do' };
  };
  const state = () => {
    const r24 = items.filter((i) => i.kind === '24h');
    const noCause = items.filter((i) => i.kind === 'over' && !(i.cause && i.note)).map((i) => ({ key: i.key }));
    return { r24, noCause };
  };
  const packet = signed ? { signedBy: 'Janet O', signedAt: '2026-10-08T14:02:00Z', page: { url: 'https://example.atlassian.net/wiki/spaces/OUT/pages/1' } } : null;
  const contextKey = variant === 'over' ? items.find((i) => i.kind === 'over').key : variant === '24h' ? items.find((i) => i.kind === '24h').key : report.key;

  /** the item a save applies to, with the same refusals as the resolvers */
  const target = (key, kind) => {
    const k = String(key || contextKey).toUpperCase();
    const i = byKey.get(k);
    if (!i || i.kind !== kind) throw new Error(`${k} is not ${kind === 'over' ? 'an over-the-limit item' : 'a 24-hour report on file'}.`);
    if (k !== contextKey && contextKey !== report.key) throw new Error(`Open ${k} itself to change it.`);
    if (packet) throw new Error(`${label} is signed off, so its record is locked.`);
    return i;
  };

  return {
    issueItem() {
      if (variant === 'outfall') {
        // what sync-items writes to the outfall item's status property
        const { limits, readings } = engineInputs(permit);
        const at = Math.max(...readings.map((x) => x.month));
        const ls = limits.filter((l) => l.outfall === '001');
        const st = permitStatus(ls, buildSeries(limits, readings), at);
        const driver = st.limits[0] ? ls.find((l) => l.id === st.limits[0].id) : null;
        const q = (permit.quarters || []).filter((x) => String(x[1] || '').trim()).pop();
        const status = { npdes: NPDES, outfall: '001', monthsToFlag: st.monthsToFlag, driver: driver ? pollutantName(driver.name) : '', asOf: monthLabel(at),
          epaLastFlag: q ? String(q[1]).trim() : '', epaQuarter: q ? q[0] : '' };
        return { item: { kind: 'outfall', npdes: NPDES, outfall: '001' }, status, ...outfallSummary(permit, '001', status) };
      }
      const base = { causes: CAUSES, monthText: label, today, locked: Boolean(packet), reportKey: report.key };
      if (variant === 'over' || variant === '24h') {
        const i = byKey.get(contextKey);
        return { ...base, item: { kind: i.kind, npdes: NPDES, month, outfall: i.outfall, parameter: i.parameter }, [i.kind === 'over' ? 'investigation' : 'report24h']: view(i) };
      }
      const { r24, noCause } = state();
      return { ...base, item: { kind: 'report', npdes: NPDES, month }, packet,
        investigations: items.filter((i) => i.kind === 'over').map(view), reports24h: r24.map(view),
        blockers: packet ? [] : blockerList(r24, noCause), ready: !packet && decide(r24, noCause).result === true };
    },
    setCause({ cause, note, issueKey }) {
      checkCause(cause);
      const text = checkNote(note);
      const i = target(issueKey, 'over');
      Object.assign(i, { cause, note: text, causeBy: 'You', causeAt: today });
      return { cause, note: text };
    },
    setCauses({ keys, cause, note }) {
      checkCause(cause);
      const text = checkNote(note);
      if (!Array.isArray(keys) || !keys.length) throw new Error('Tick at least one item.');
      const targets = keys.map((k) => target(k, 'over'));
      for (const i of targets) Object.assign(i, { cause, note: text, causeBy: 'You', causeAt: today });
      return { saved: targets.map((i) => i.key), cause, note: text };
    },
    set24h({ issueKey, ...input }) {
      const i = target(issueKey, '24h');
      const rec = check24hRecord(input, { month, today });
      Object.assign(i, rec, { recordBy: 'You' });
      return { key: i.key, ...rec };
    },
    packet() {
      const d = packetData(after, month, { items: items.map(view), signedBy: packet ? packet.signedBy : '', signedAt: packet ? packet.signedAt : '', auditHash: '', monthsToFlag: a.after });
      return { filename: `${d.title.replace(/[^A-Za-z0-9]+/g, '-')}.html`, html: packetHtml(d), draft: d.draft };
    },
  };
}

