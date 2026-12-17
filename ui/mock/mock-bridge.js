// Stand-in for @forge/bridge outside Jira (vite --mode mock). Serves the same bundled EPA
// snapshot the app loads into Forge SQL, through the same resolver names.
import { statusOf } from '../../permits/status.js';
import { RULE_BOOKS } from '../../rules/rule-book.js';
import { assessReport, worstPerMonth } from '../../reports/assess.js';
import { validateRows } from '../../reports/validate-rows.js';
import { monthIndex, monthLabel } from '../../engine/calendar.js';
import { panelMock } from '../../tracking/panel-mock.js';

const chunks = import.meta.glob('../../permits/snapshot/chunks/*.json', { eager: true, import: 'default' });
const index = (await import('../../permits/snapshot/index.json')).default;
const reports = (await import('../../permits/snapshot/reports.json')).default;
const permits = new Map();
for (const c of Object.values(chunks)) for (const p of c.permits) permits.set(p.npdes, p);

const params = new URLSearchParams(location.search);
const moduleKey = params.get('module') || 'outfall-home';
const loadState = params.get('seed') || 'loaded';
let loaded = loadState === 'loaded' ? index.chunks : loadState === 'loading' ? 12 : 0;
const tracked = new Map();
const listeners = new Set();
// the work-item panels: ?item=report | report-signed | over | 24h | outfall
const panel = panelMock(permits, reports, params.get('item') || 'report');

// months added in this session, as the app's table records them
const added = new Set();

const handlers = {
  progress: () => ({ state: loaded >= index.chunks ? 'loaded' : loaded ? 'loading' : 'empty', done: loaded, total: index.chunks, casebookReady: loaded > 0, through: index.through, permits: index.permits }),
  'start-seed': () => { loaded = 1; return handlers.progress(); },
  permit: ({ npdes }) => permits.get(String(npdes).toUpperCase()) || null,
  board: () => [...permits.values()].map((p) => ({ ...statusOf(p, index.through), name: p.name, city: p.city, state: p.state,
    facilityType: p.facilityType, major: p.major, projectKey: tracked.get(p.npdes) || null }))
    .sort((a, b) => a.monthsToFlag - b.monthsToFlag || a.npdes.localeCompare(b.npdes)),
  'next-report': ({ npdes }) => (reports[npdes] ? { month: reports[npdes].rows[0][1], values: reports[npdes].rows.length, maximaOver: npdes === 'PA0026239' ? ['74055'] : [],
    ...(added.has(npdes) ? { added: `${tracked.get(npdes)}-2` } : {}) } : null),
  tracked: ({ npdes }) => (tracked.has(npdes) ? { projectKey: tracked.get(npdes), list24h: [] } : null),
  'maximum-limits': ({ npdes }) => {
    const p = permits.get(npdes);
    const seen = new Map();
    for (const l of p ? p.limits : []) if (!l.monthlyAvg && /(DAILY|INST)\s*(MX|MAX)/i.test(l.statDesc) && !seen.has(l.parameter)) seen.set(l.parameter, { parameter: l.parameter, name: l.name, statDesc: l.statDesc });
    return [...seen.values()];
  },
  track: ({ npdes }) => { tracked.set(npdes, `${npdes.slice(0, 2)}${npdes.slice(-5)}`); return { projectKey: tracked.get(npdes) }; },
  'rule-book': () => ({ books: RULE_BOOKS, snapshot: index }),
  settings: () => ({ progress: handlers.progress(), loadedMs: Date.UTC(2026, 11, 16, 9, 0), snapshot: index, books: RULE_BOOKS,
    spaces: [{ id: '1', key: 'ENV', name: 'Environmental compliance' }, { id: '2', key: 'OPS', name: 'Plant operations' }], packetSpace: 'ENV' }),
  'set-packet-space': (p) => ({ packetSpace: p.key }),
  'reload-seed': () => ({ state: 'loading', done: 1, total: index.chunks }),
  prefs: () => ({}),
  'set-prefs': (p) => p,
  'add-report': ({ npdes, rows }) => {
    const p = permits.get(npdes);
    const r = reports[npdes];
    // the same refusals the real resolver gives
    if (!tracked.has(npdes)) throw new Error(`Track ${npdes} in Jira before adding its reports.`);
    if (rows) {
      const v = validateRows(rows, p);
      if (!v.ok) throw new Error(v.error);
      rows = v.rows;
    }
    const month = rows ? rows[0].month : r.rows[0][1];
    if (added.has(`${npdes}|${month}`)) throw new Error(`${monthLabel(monthIndex(month))} is already added for ${npdes} (${tracked.get(npdes)}-2). Outfall opens a month's work once.`);
    const use = rows || r.rows.map((v) => ({ limitId: r.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8], unit: v[9] }));
    const a = assessReport(p, use, []);
    // keep the added month, as the app's database does: the worst value per limit for the count,
    // and every value (one per limit and unit) as reported
    const idx = new Map(p.limits.map((l, i) => [l.id, i]));
    const row = (u) => [idx.get(u.limitId), u.month, u.value, u.nodi || '', '', '', '', u.limit ?? null, u.qualifier || '', u.unit || '', 'import'];
    p.values = [...p.values, ...worstPerMonth(use, p).filter((u) => idx.has(u.limitId)).map(row)];
    p.reported = [...(p.reported || []), ...worstPerMonth(use, p, true).filter((u) => idx.has(u.limitId)).map(row)];
    const key = tracked.get(npdes);
    added.add(npdes);
    added.add(`${npdes}|${a.month}`);
    const created = [{ key: `${key}-2`, kind: 'report' }, ...a.groups.map((g, i) => ({ key: `${key}-${i + 3}`, kind: 'over' }))];
    return { npdes, month: a.month, values: use.length, before: a.before, after: a.after, over: a.over.length, investigations: a.groups.length, created, projectKey: key };
  },
  'issue-item': () => panel.issueItem(),
  'set-cause': (p) => panel.setCause(p),
  'set-24h': (p) => panel.set24h(p),
  'set-causes': (p) => panel.setCauses(p),
  packet: () => panel.packet(),
  audit: () => ({ filename: 'audit.json', json: '[]' }),
};

export async function invoke(name, payload = {}) {
  const h = handlers[name];
  if (!h) throw new Error(`mock bridge: no resolver ${name}`);
  // a resolver that throws answers { error }, as src/index.js does
  try {
    return structuredClone(await h(payload));
  } catch (e) {
    return { error: String(e.message || e) };
  }
}

export const view = {
  async submit(data) { console.log('view.submit', JSON.stringify(data)); },
  async getContext() {
    return { moduleKey, siteUrl: 'https://example.atlassian.net', localId: `ari:cloud:ecosystem::extension/mock-app/mock-env/static/${moduleKey}`, extension: { type: moduleKey, issue: params.get('issue') ? { key: params.get('issue') } : undefined } };
  },
  theme: {
    async enable() {
      // what Jira injects for Custom UI: the Atlassian token CSS and the theme attributes
      const [light, dark, typography] = await Promise.all([
        import('@atlaskit/tokens/dist/esm/artifacts/themes/atlassian-light.js'),
        import('@atlaskit/tokens/dist/esm/artifacts/themes/atlassian-dark.js'),
        import('@atlaskit/tokens/dist/esm/artifacts/themes/atlassian-typography.js'),
      ]);
      const style = document.createElement('style');
      style.textContent = light.default + dark.default + typography.default;
      document.head.appendChild(style);
      const mode = params.get('theme') === 'dark' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-color-mode', mode);
      document.documentElement.setAttribute('data-theme', 'light:light dark:dark typography:typography');
    },
  },
  async refresh() {},
};

export const router = { async open(url) { console.log('router.open', url); }, async navigate(url) { console.log('router.navigate', url); } };
export const showFlag = (f) => console.log('flag', f);

export const realtime = {
  async subscribeGlobal(channel, cb) { listeners.add(cb); return { unsubscribe() { listeners.delete(cb); } }; },
};

// Automation's settings form listens for the host's save event; outside Jira nothing sends it.
export const events = {
  async on() { return { unsubscribe() {} }; },
  async emit() {},
};
