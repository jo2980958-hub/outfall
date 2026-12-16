// Daily: refresh every tracked permit's outfall items (property, fields) and the graph objects.
import { sql } from '@forge/sql';
import { loadPermit } from '../permits/store.js';
import { syncOutfallItems } from './sync-items.js';
import { syncGraph } from '../graph/connector.js';

export async function dailyRefresh() {
  const tracked = (await sql.executeRaw('SELECT npdes FROM tracked')).rows;
  for (const t of tracked) {
    try {
      await syncOutfallItems(t.npdes, await loadPermit(t.npdes));
    } catch (e) {
      console.log(`refresh ${t.npdes} failed: ${e}`);
    }
  }
  try { await syncGraph(); } catch (e) { console.log(`graph sync failed: ${e}`); }
  return { tracked: tracked.length };
}
