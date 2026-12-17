// A value over its limit whose cause is a treatment upset needs a 24-hour report (40 CFR
// 122.41(l)(6)(ii)(B)): open that report's work item when the cause is saved, unless the month
// already has one for the pollutant and outfall.
import { route } from '@forge/api';
import { sql } from '@forge/sql';
import { post, adf } from '../jira/jira-rest.js';
import { ITEM_PROP } from './sync-items.js';
import { itemsFor, recordItems } from './item-store.js';
import { pollutantName } from '../strip/words.js';
import { monthIndex, monthLabel } from '../engine/calendar.js';

/**
 * @param {{ npdes: string, month: string, outfall: string, parameter: string }[]} targets over-the-limit items given the upset cause
 * @param {(npdes: string) => Promise<any>} loadPermit
 * @returns {Promise<string[]>} keys of the 24-hour items opened
 */
export async function open24hForUpsets(targets, loadPermit) {
  const opened = [];
  const done = new Set();
  for (const t of targets) {
    const at = `${t.npdes}|${t.month}|${t.outfall}|${t.parameter}`;
    if (done.has(at)) continue;
    done.add(at);
    const month = await itemsFor(t.npdes, t.month);
    if (month.some((i) => i.kind === '24h' && i.outfall === t.outfall && i.parameter === t.parameter)) continue;
    const tracked = (await sql.prepare('SELECT * FROM tracked WHERE npdes = ?').bindParams(t.npdes).execute()).rows[0];
    if (!tracked) throw new Error(`${t.npdes} is not tracked in Jira.`);
    const permit = await loadPermit(t.npdes);
    const name = pollutantName(permit?.limits.find((l) => l.outfall === t.outfall && l.parameter === t.parameter)?.name || t.parameter);
    const label = monthLabel(monthIndex(t.month));
    const value = { npdes: t.npdes, month: t.month, kind: '24h', parameter: t.parameter, outfall: t.outfall };
    let issue;
    try {
      issue = await post(route`/rest/api/3/issue`, {
        fields: {
          project: { id: tracked.project_id }, issuetype: { id: tracked.outfall_issue }, labels: ['outfall', 'outfall-24h'],
          summary: `24-hour report · ${name} upset · outfall ${t.outfall} · ${label}`,
          description: adf([
            `${name} at outfall ${t.outfall} broke its limit in ${label}, and its cause is recorded as a treatment upset.`,
            'An upset that breaks a limit is reported to the permitting authority by phone within 24 hours of becoming aware of it, and in writing within 5 days (40 CFR 122.41(l)(6)(ii)(B) and (l)(6)(i)).',
            'Before the monthly report is signed off, Outfall checks that this report is on file: record the date you phoned, the date the written report went and its reference in the Outfall panel, then close this item.',
          ]),
        },
        properties: [{ key: ITEM_PROP, value }],
      });
    } catch (e) {
      throw new Error(`The cause is saved, but Jira refused the 24-hour report an upset needs (${String(/** @type {any} */ (e)?.message || e).slice(0, 200)}). Sign-off stays refused until it's on file: save the cause again to open it.`);
    }
    await recordItems([{ key: issue.key, id: issue.id, ...value }]);
    opened.push(issue.key);
  }
  return opened;
}
