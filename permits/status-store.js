// One way to write a permit's headline status to Forge SQL.
import { sql } from '@forge/sql';

export const STATUS_COLUMNS = '(npdes,as_of,months_to_flag,driver_limit,driver_name,driver_outfall,epa_last_flag,epa_last_q,ceiling,updated_ms)';

/** @param {ReturnType<typeof import('./status.js').statusOf>} s */
export function statusRow(s) {
  return [s.npdes, s.asOf, s.monthsToFlag, s.driverLimit, s.driverName, s.driverOutfall, s.epaLastFlag, s.epaLastQuarter, s.ceiling ? JSON.stringify(s.ceiling) : null, Date.now()];
}

/** @param {ReturnType<typeof import('./status.js').statusOf>} s */
export async function writeStatus(s) {
  await sql.prepare(`REPLACE INTO permit_status ${STATUS_COLUMNS} VALUES (?,?,?,?,?,?,?,?,?,?)`).bindParams(...statusRow(s)).execute();
}
