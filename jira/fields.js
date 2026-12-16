// Outfall's two custom fields ("Months to EPA flag", "EPA's last flag") and the indexed
// work-item properties behind JQL.
import { route } from '@forge/api';
import { get, put, extensionKey } from './jira-rest.js';

export const FIELD_MONTHS = 'months-to-flag-field';
export const FIELD_EPA = 'epa-last-flag-field';

let fieldIds = null;

async function ids() {
  if (fieldIds) return fieldIds;
  const all = await get(route`/rest/api/3/field`);
  // Only this installation's own fields: a second install of Outfall (another environment) on the
  // same site owns fields with the same names, and writing to those answers 403.
  const find = (m) => all.find((f) => f.schema?.custom === extensionKey(m))?.id || null;
  fieldIds = { months: find(FIELD_MONTHS), epa: find(FIELD_EPA) };
  return fieldIds;
}

/**
 * Write both fields on a set of work items.
 * @param {{ id: string, monthsToFlag: number, epaLastFlag: string }[]} items
 */
export async function writeFields(items) {
  const f = await ids();
  const updates = [];
  if (f.months) updates.push(...items.map((i) => ({ fieldId: f.months, value: i.monthsToFlag >= 99 ? null : i.monthsToFlag, issueIds: [Number(i.id)] })));
  if (f.epa) updates.push(...items.map((i) => ({ fieldId: f.epa, value: i.epaLastFlag || null, issueIds: [Number(i.id)] })));
  for (const u of updates) {
    await put(route`/rest/api/3/app/field/${u.fieldId}/value`, { updates: [{ issueIds: u.issueIds, value: u.value }] });
  }
  return f;
}

/** Which field ids this installation owns (for checks and the rule book). */
export async function ownedFieldIds() {
  fieldIds = null;
  return ids();
}
