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
