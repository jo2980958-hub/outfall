// Thin wrappers over Jira's REST API, as the app. Every call throws with Jira's own message on
// failure so the page can show what went wrong.
import { asApp, route, assumeTrustedRoute, getAppContext } from '@forge/api';

/**
 * @param {string} method
 * @param {import('@forge/api').Route | string} path
 * @param {unknown} [body]
 */
export async function jira(method, path, body) {
  const r = await asApp().requestJira(typeof path === 'string' ? assumeTrustedRoute(path) : path, {
    method,
    headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) {
    const err = new Error(`Jira ${method} ${String(path).slice(0, 80)} -> ${r.status}: ${text.slice(0, 400)}`);
    /** @type {any} */ (err).status = r.status;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

export const get = (p) => jira('GET', p);
export const post = (p, b) => jira('POST', p, b);
export const put = (p, b) => jira('PUT', p, b);

/**
 * Pair a bulk-create response with the requests that produced it. Jira returns only the items it
 * made, in request order, and names each failure by its position (failedElementNumber), so the
 * created items belong to the positions that did not fail. Pure.
 * @template T
 * @param {T[]} requests the issueUpdates sent
 * @param {{ issues?: { id: string, key: string }[], errors?: { failedElementNumber?: number }[] }} response
 * @returns {{ made: { request: T, issue: { id: string, key: string } }[], failed: { request: T, error: any }[] }}
 */
export function matchBulk(requests, response) {
  const issues = response?.issues || [];
  const errors = response?.errors || [];
  const failedAt = new Map(errors.map((e) => [Number(e.failedElementNumber), e]));
  const ok = requests.map((_, i) => i).filter((i) => !failedAt.has(i));
  if (ok.length !== issues.length) {
    throw new Error(`Jira made ${issues.length} of ${requests.length} work items and its answer doesn't say which failed, so Outfall can't tell them apart.`);
  }
  return {
    made: ok.map((i, n) => ({ request: requests[i], issue: issues[n] })),
    failed: [...failedAt.entries()].filter(([i]) => i >= 0 && i < requests.length).map(([i, error]) => ({ request: requests[i], error })),
  };
}

/** @param {string} key @param {string} prop @param {unknown} value */
export function setIssueProperty(key, prop, value) {
  return jira('PUT', route`/rest/api/3/issue/${key}/properties/${prop}`, value);
}

/** @param {string} key @param {string} prop */
export async function getIssueProperty(key, prop) {
  try {
    return (await jira('GET', route`/rest/api/3/issue/${key}/properties/${prop}`)).value;
  } catch (e) {
    if (/** @type {any} */ (e).status === 404) return null;
    throw e;
  }
}

/**
 * JQL search, all pages.
 * @param {string} jql
 * @param {string[]} [fields]
 * @param {string[]} [properties] work-item property keys to return
 */
export async function search(jql, fields = ['summary', 'status', 'labels'], properties = []) {
  const out = [];
  let nextPageToken;
  do {
    const page = await jira('POST', route`/rest/api/3/search/jql`, { jql, fields, properties, maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) });
    out.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken);
  return out;
}

/** The ARI Jira uses for one of this app's static modules (validators, fields). @param {string} moduleKey */
export function extensionKey(moduleKey) {
  const ctx = getAppContext();
  const appId = String(ctx.appAri).split('/').pop();
  const envId = String(ctx.environmentAri).split('/').pop();
  return `ari:cloud:ecosystem::extension/${appId}/${envId}/static/${moduleKey}`;
}

/** Atlassian Document Format paragraphs from plain lines. @param {string[]} lines */
export function adf(lines) {
  return { type: 'doc', version: 1, content: lines.filter(Boolean).map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) };
}
