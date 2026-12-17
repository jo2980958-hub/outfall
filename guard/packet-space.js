// Which Confluence space certification packets go to. An admin picks one in Outfall settings;
// until then Outfall uses a space whose name says it is for this work, and only then the first space.
import { asApp, route } from '@forge/api';
import { kvs } from '@forge/kvs';

const KEY = 'packet-space';
const HINT = /outfall|complian|environment|permit|npdes|ehs/i;

/** @typedef {{ id: string, key: string, name: string }} Space */

/** Pure: the space to use. @param {Space[]} spaces @param {string|null|undefined} savedKey @returns {Space|null} */
export function chooseSpace(spaces, savedKey) {
  if (!spaces.length) return null;
  return spaces.find((s) => s.key === savedKey) || spaces.find((s) => HINT.test(`${s.name} ${s.key}`)) || spaces[0];
}

/** Pure: the cursor of the next page of a Confluence v2 list, or null on the last page. @param {any} body */
export function nextCursor(body) {
  const next = body?._links?.next;
  if (!next) return null;
  const m = /[?&]cursor=([^&]+)/.exec(String(next));
  return m ? decodeURIComponent(m[1]) : null;
}

/** Global spaces Outfall can write to, every page, or null when Outfall is not installed in Confluence. @returns {Promise<Space[]|null>} */
export async function listSpaces() {
  try {
    const out = [];
    let cursor = null;
    for (let page = 0; page < 40; page++) {
      const r = await asApp().requestConfluence(cursor
        ? route`/wiki/api/v2/spaces?limit=250&type=global&status=current&cursor=${cursor}`
        : route`/wiki/api/v2/spaces?limit=250&type=global&status=current`);
      if (!r.ok) return null;
      const body = await r.json();
      out.push(...(body.results || []).map((s) => ({ id: String(s.id), key: s.key, name: s.name })));
      cursor = nextCursor(body);
      if (!cursor) break;
    }
    return out;
  } catch {
    return null;
  }
}

export async function savedSpaceKey() {
  return (await kvs.get(KEY)) || null;
}

/** @param {string} key */
export async function saveSpaceKey(key) {
  const spaces = (await listSpaces()) || [];
  if (!spaces.some((s) => s.key === key)) throw new Error('That Confluence space is not available to Outfall.');
  await kvs.set(KEY, key);
  return key;
}

/** The space packets go to right now, or null. */
export async function packetSpace() {
  const spaces = await listSpaces();
  return spaces ? chooseSpace(spaces, await savedSpaceKey()) : null;
}
