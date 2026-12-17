// Create work items in Jira's bulk chunks of 50. Each chunk's items are recorded as soon as Jira
// makes them, so a later failure never orphans them; what Jira refuses (one element, or a whole
// chunk that threw) comes back in `failed` for the caller to report. No Forge imports.

/**
 * @param {any[]} updates issueUpdates, each with properties[0].value.kind
 * @param {(chunk: any[]) => Promise<{ made: { request: any, issue: any }[], failed: { request: any, error: any }[] }>} createChunk
 * @param {(made: { request: any, issue: any }[]) => Promise<void>} record
 */
export async function createInChunks(updates, createChunk, record) {
  const made = [];
  /** @type {{ request: any, summary: string, kind: string, error: any }[]} */
  const failed = [];
  for (let i = 0; i < updates.length; i += 50) {
    const chunk = updates.slice(i, i + 50);
    let m;
    try {
      m = await createChunk(chunk);
    } catch (e) {
      m = { made: [], failed: chunk.map((request) => ({ request, error: String(/** @type {any} */ (e)?.message || e) })) };
    }
    await record(m.made);
    made.push(...m.made);
    failed.push(...m.failed.map((f) => ({ request: f.request, summary: f.request.fields.summary, kind: f.request.properties[0].value.kind, error: f.error })));
  }
  return { made, failed };
}
