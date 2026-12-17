// The one place pages talk to Forge.
import { invoke, view, realtime, router } from '@forge/bridge';

/**
 * @template T
 * @param {string} name resolver name
 * @param {object} [payload]
 * @returns {Promise<T>}
 */
export async function call(name, payload) {
  const r = await invoke(name, payload);
  if (r && typeof r === 'object' && !Array.isArray(r) && typeof r.error === 'string') throw new Error(r.error);
  return r;
}

export async function context() {
  return view.getContext();
}

export async function enableTheme() {
  try { await view.theme.enable(); } catch { /* older hosts: light only */ }
}

/**
 * Subscribe to a realtime channel; returns an unsubscribe function. Falls back silently when
 * Realtime is unavailable (the caller also polls).
 * @param {string} channel
 * @param {(payload: any) => void} cb
 */
export async function subscribe(channel, cb) {
  try {
    const sub = await realtime.subscribeGlobal(channel, (payload) => {
      if (typeof payload !== 'string') return cb(payload);
      // the bridge also sends control messages such as "SUBSCRIPTION_STARTED"; only JSON is ours
      try { cb(JSON.parse(payload)); } catch { /* not a message from Outfall */ }
    });
    return () => sub.unsubscribe();
  } catch {
    return () => {};
  }
}

export function openUrl(url) {
  return router.open(url);
}
