// Forge SQL schema for Outfall. DDL runs only through the migration runner (Forge SQL allows
// 25 DDL requests a minute per installation; running DDL on every call trips it).
import { migrationRunner } from '@forge/sql';

const MIGRATIONS = [
  ['001-permit', `CREATE TABLE IF NOT EXISTS permit (
    npdes VARCHAR(16) PRIMARY KEY, state CHAR(2), name VARCHAR(160), city VARCHAR(80),
    facility_type VARCHAR(16), major TINYINT, permit_status VARCHAR(8), water VARCHAR(160), full_limits TINYINT)`],
  ['002-limit', `CREATE TABLE IF NOT EXISTS limit_def (
    id VARCHAR(80) PRIMARY KEY, npdes VARCHAR(16), ord INT, outfall VARCHAR(8), parameter VARCHAR(8),
    name VARCHAR(160), location VARCHAR(4), stat_base VARCHAR(4), stat_desc VARCHAR(40), monthly_avg TINYINT,
    qualifier VARCHAR(2), limit_std DOUBLE, unit VARCHAR(40), grp VARCHAR(2), INDEX limit_npdes (npdes))`],
  ['003-dmr', `CREATE TABLE IF NOT EXISTS dmr_value (
    limit_id VARCHAR(80), month CHAR(7), value_std DOUBLE NULL, nodi VARCHAR(4), violation VARCHAR(8),
    rnc VARCHAR(4), received VARCHAR(12), limit_std DOUBLE, qualifier VARCHAR(2), source VARCHAR(12),
    npdes VARCHAR(16), PRIMARY KEY (limit_id, month), INDEX dmr_npdes (npdes))`],
  ['004-quarter', `CREATE TABLE IF NOT EXISTS epa_quarter (
    npdes VARCHAR(16), yq CHAR(5), hlrnc VARCHAR(2), nume90 INT, PRIMARY KEY (npdes, yq))`],
  ['005-enforcement', `CREATE TABLE IF NOT EXISTS enforcement (
    npdes VARCHAR(16), enf_id VARCHAR(40), settled VARCHAR(12), kind VARCHAR(120), agency VARCHAR(12),
    fed_penalty DOUBLE, state_penalty DOUBLE, PRIMARY KEY (npdes, enf_id, kind))`],
  ['006-status', `CREATE TABLE IF NOT EXISTS permit_status (
    npdes VARCHAR(16) PRIMARY KEY, as_of CHAR(7), months_to_flag INT, driver_limit VARCHAR(80),
    driver_name VARCHAR(160), driver_outfall VARCHAR(8), epa_last_flag VARCHAR(2), epa_last_q CHAR(5), updated_ms BIGINT,
    INDEX status_mtf (months_to_flag))`],
  ['007-seed', `CREATE TABLE IF NOT EXISTS seed_job (
    chunk_no INT PRIMARY KEY, status VARCHAR(12), rows_loaded INT, finished_ms BIGINT)`],
  ['008-seed-run', `CREATE TABLE IF NOT EXISTS seed_run (id INT PRIMARY KEY, run_ms BIGINT, total INT)`],
  ['009-tracked', `CREATE TABLE IF NOT EXISTS tracked (
    npdes VARCHAR(16) PRIMARY KEY, project_key VARCHAR(16), project_id VARCHAR(20), outfall_issue VARCHAR(24),
    list24h TEXT, created_ms BIGINT)`],
  ['010-audit', `CREATE TABLE IF NOT EXISTS audit (
    seq INT AUTO_INCREMENT PRIMARY KEY, at_ms BIGINT, kind VARCHAR(24), npdes VARCHAR(16),
    detail TEXT, prev_hash CHAR(64), hash CHAR(64))`],
  // Outfall's own record of the work items it opened. The sign-off guard and re-import checks read
  // this, not JQL, because Jira's search index can lag a freshly created work item by seconds.
  ['011-month-item', `CREATE TABLE IF NOT EXISTS month_item (
    issue_key VARCHAR(24) PRIMARY KEY, issue_id VARCHAR(20), npdes VARCHAR(16), month CHAR(7), kind VARCHAR(8),
    parameter VARCHAR(8), outfall VARCHAR(8), cause VARCHAR(80), note TEXT, cause_by VARCHAR(80), cause_ms BIGINT,
    created_ms BIGINT, INDEX month_item_npdes (npdes, month))`],
  ['012-dmr-unit', 'ALTER TABLE dmr_value ADD COLUMN unit VARCHAR(40)'],
  // The 24-hour report on file for a maximum-limit breach: when the permitting authority was phoned,
  // when the written report went, and its reference. The sign-off guard reads it.
  ['013-report-24h', `CREATE TABLE IF NOT EXISTS report_24h (
    issue_key VARCHAR(24) PRIMARY KEY, phoned_on CHAR(10), written_on CHAR(10), reference VARCHAR(120),
    by_account VARCHAR(80), saved_ms BIGINT)`],
  ['014-status-ceiling', 'ALTER TABLE permit_status ADD COLUMN ceiling TEXT'],
  // Every value a month's report carried, one per limit and unit. dmr_value keeps the one EPA's
  // comparison counts (the worst), so a concentration and its load land here side by side.
  ['015-report-value', `CREATE TABLE IF NOT EXISTS report_value (
    limit_id VARCHAR(80), month CHAR(7), unit VARCHAR(40), value_std DOUBLE NULL, nodi VARCHAR(4), limit_std DOUBLE,
    qualifier VARCHAR(2), npdes VARCHAR(16), PRIMARY KEY (limit_id, month, unit), INDEX report_value_npdes (npdes))`],
  // one "add a month" at a time per permit and month
  ['016-month-lock', 'CREATE TABLE IF NOT EXISTS month_lock (npdes VARCHAR(16), month CHAR(7), ms BIGINT, PRIMARY KEY (npdes, month))'],
  // audit rows chained per permit (rows written before this carry no chain and are checked by hash)
  ['017-audit-chain', 'ALTER TABLE audit ADD COLUMN chain VARCHAR(8)'],
  // when a monthly report was signed off (0 = reopened since); the record lock reads this, not an issue property
  ['018-signed', 'ALTER TABLE month_item ADD COLUMN signed_ms BIGINT'],
];

let applied = false;

/** Apply pending migrations once per warm function instance. */
export async function migrate() {
  if (applied) return [];
  let runner = migrationRunner;
  for (const [name, ddl] of MIGRATIONS) runner = runner.enqueue(name, ddl);
  const done = await runner.run();
  applied = true;
  return done;
}
