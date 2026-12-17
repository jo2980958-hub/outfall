// What the Outfall settings page shows: where the EPA records stand (through which month, how
// many permits, when they were last loaded) and the rules Outfall applies.
import { sql } from '@forge/sql';
import { seedProgress } from '../permits/seed.js';
import { SNAPSHOT } from '../permits/snapshot-chunks.js';
import { RULE_BOOKS } from '../rules/rule-book.js';
import { listSpaces, savedSpaceKey, chooseSpace } from '../guard/packet-space.js';

export async function settings() {
  const progress = await seedProgress();
  let loadedMs = null;
  if (progress.state === 'loaded') {
    const r = (await sql.executeRaw("SELECT MAX(finished_ms) AS at FROM seed_job WHERE status = 'done'")).rows[0];
    loadedMs = r && r.at ? Number(r.at) : null;
  }
  const spaces = await listSpaces();
  const chosen = spaces ? chooseSpace(spaces, await savedSpaceKey()) : null;
  return { progress, loadedMs, snapshot: SNAPSHOT, books: RULE_BOOKS, spaces, packetSpace: chosen ? chosen.key : null };
}
