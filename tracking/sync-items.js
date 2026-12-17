// One Jira work item per outfall, kept in step with the engine: months to EPA flag and EPA's
// latest quarterly code live in an indexed property (JQL) and in two custom fields.
import { route } from '@forge/api';
import { sql } from '@forge/sql';
import { post, setIssueProperty, adf } from '../jira/jira-rest.js';
import { forgetItem, outfallItems, recordItems } from './item-store.js';
import { writeFields } from '../jira/fields.js';
import { buildSeries, permitStatus } from '../engine/permit.js';
import { monthIndex, monthLabel, quarterLabel } from '../engine/calendar.js';
import { engineInputs } from '../permits/from-bundle.js';
import { titleCase, pollutantName, monthsPhrase } from '../strip/words.js';

export const ITEM_PROP = 'outfall.item';
export const STATUS_PROP = 'outfall.status';

/** Latest month in the permit's values. */
function lastMonth(permit) {
  let m = 0;
  for (const v of permit.values) m = Math.max(m, monthIndex(v[1]));
  return m;
}

/**
 * Months to flag per outfall at the permit's latest month.
 * @param {any} permit
 */
export function outfallStatuses(permit) {
  const { limits, readings } = engineInputs(permit);
  const series = buildSeries(limits, readings);
  const at = lastMonth(permit);
  const outfalls = [...new Set(limits.filter((l) => l.monthlyAvg).map((l) => l.outfall))].sort();
  const quarters = (permit.quarters || []).filter((q) => String(q[1] || '').trim());
  const epa = quarters.length ? quarters[quarters.length - 1] : null;
  return outfalls.map((o) => {
    const ls = limits.filter((l) => l.outfall === o);
    const st = permitStatus(ls, series, at);
    const driver = st.limits[0] ? ls.find((l) => l.id === st.limits[0].id) : null;
    return { outfall: o, monthsToFlag: st.monthsToFlag, driver: driver ? pollutantName(driver.name) : '', asOf: at,
      epaLastFlag: epa ? String(epa[1]).trim() : '', epaQuarter: epa ? epa[0] : '' };
  });
}

/**
 * Create missing outfall items and refresh every outfall item's property and fields.
 * @param {string} npdes
 * @param {any} permit
 */
export async function syncOutfallItems(npdes, permit) {
  const t = (await sql.prepare('SELECT * FROM tracked WHERE npdes = ?').bindParams(npdes).execute()).rows[0];
  if (!t) return [];
  const byOutfall = new Map((await outfallItems(npdes)).map((r) => [r.outfall, { key: r.issue_key, id: r.issue_id }]));
  const out = [];
  for (const s of outfallStatuses(permit)) {
    const status = { npdes, outfall: s.outfall, monthsToFlag: s.monthsToFlag, epaLastFlag: s.epaLastFlag, epaQuarter: s.epaQuarter,
      asOf: monthLabel(s.asOf), driver: s.driver, words: monthsPhrase(s.monthsToFlag) };
    const create = async () => {
      const made = await post(route`/rest/api/3/issue`, {
        fields: {
          project: { id: t.project_id }, issuetype: { id: t.outfall_issue },
          summary: `Outfall ${s.outfall} · ${titleCase(permit.name)} · ${npdes}`,
          labels: ['outfall', 'outfall-pipe'],
          description: adf([
            `Permitted outfall ${s.outfall} of NPDES permit ${npdes} (${titleCase(permit.name)}, ${[permit.city, permit.state].filter(Boolean).join(', ')}).`,
            'Outfall keeps "Months to EPA flag" on this item current from the monthly reports. Open the Outfall panel for the six-month strip.',
          ]),
        },
        properties: [{ key: ITEM_PROP, value: { kind: 'outfall', npdes, outfall: s.outfall } }],
      });
      await recordItems([{ key: made.key, id: made.id, npdes, month: '', kind: 'outfall', outfall: s.outfall }]);
      return made;
    };
    let item = byOutfall.get(s.outfall) || (await create());
    try {
      await setIssueProperty(item.key, STATUS_PROP, status);
    } catch (e) {
      // the outfall's work item was deleted in Jira: forget it and open a new one, so one deleted item
      // never stops later reports or the daily refresh
      if (/** @type {any} */ (e).status !== 404) throw e;
      await forgetItem(item.key);
      item = await create();
      await setIssueProperty(item.key, STATUS_PROP, status);
    }
    out.push({ key: item.key, id: item.id, ...status });
  }
  try {
    await writeFields(out);
  } catch (e) {
    console.log(`custom fields not written: ${e}`);
  }
  return out;
}

export { quarterLabel };
