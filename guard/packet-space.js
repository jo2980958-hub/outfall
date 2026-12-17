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

/** Global spaces Outfall can write to, or null when Outfall is not installed in Confluence. @returns {Promise<Space[]|null>} */
export async function listSpaces() {
  try {
    const r = await asApp().requestConfluence(route`/wiki/api/v2/spaces?limit=100&type=global&status=current`);
    if (!r.ok) return null;
    return ((await r.json()).results || []).map((s) => ({ id: String(s.id), key: s.key, name: s.name }));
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
