// The one place pages talk to Forge.
import { invoke, view, realtime, router } from '@forge/bridge';

/**
 * @template T
 * @param {string} name resolver name
 * @param {object} [payload]
 * @returns {Promise<T>}
 */
export function call(name, payload) {
  return invoke(name, payload);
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
      cb(typeof payload === 'string' ? JSON.parse(payload) : payload);
    });
    return () => sub.unsubscribe();
  } catch {
    return () => {};
  }
}

export function openUrl(url) {
  return router.open(url);
}
