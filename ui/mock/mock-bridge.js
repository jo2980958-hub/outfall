// Stand-in for @forge/bridge outside Jira (vite --mode mock). Serves the same bundled EPA
// snapshot the app loads into Forge SQL, through the same resolver names.
import { statusOf } from '../../permits/status.js';
import { RULE_BOOKS } from '../../rules/rule-book.js';
import { assessReport } from '../../reports/assess.js';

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
const CAUSES = ['Treatment upset', 'Equipment or power failure', 'Storm or high inflow', 'Industrial user discharge', 'Sampling or lab error', 'Limit changed this month', 'Under investigation'];
const MOCK_ITEMS = {
  report: { item: { kind: 'report', npdes: 'PA0026239', month: '2026-09' }, packet: null, causes: CAUSES,
    guard: { result: false, errorMessage: 'Outfall: sign-off refused. 24-hour report PA26239-9 is still open (40 CFR 122.41(l)(6)); PA26239-4, PA26239-5 have no recorded cause.' } },
  outfall: { item: { kind: 'outfall', npdes: 'PA0026239', outfall: '001' }, causes: CAUSES,
    status: { monthsToFlag: 0, asOf: 'Sep 2026', driver: 'Ammonia', epaLastFlag: 'E', epaQuarter: '20264' } },
  over: { item: { kind: 'over', npdes: 'PA0026239', month: '2026-09' }, causes: CAUSES },
  '24h': { item: { kind: '24h', npdes: 'PA0026239', month: '2026-09' }, causes: CAUSES },
};

const handlers = {
  progress: () => ({ state: loaded >= index.chunks ? 'loaded' : loaded ? 'loading' : 'empty', done: loaded, total: index.chunks, casebookReady: loaded > 0, through: index.through, permits: index.permits }),
  'start-seed': () => { loaded = 1; return handlers.progress(); },
  permit: ({ npdes }) => permits.get(String(npdes).toUpperCase()) || null,
  board: () => [...permits.values()].map((p) => ({ ...statusOf(p, index.through), name: p.name, city: p.city, state: p.state,
    facilityType: p.facilityType, major: p.major, projectKey: tracked.get(p.npdes) || null }))
    .sort((a, b) => a.monthsToFlag - b.monthsToFlag || a.npdes.localeCompare(b.npdes)),
  'next-report': ({ npdes }) => (reports[npdes] ? { month: reports[npdes].rows[0][1], values: reports[npdes].rows.length } : null),
  tracked: ({ npdes }) => (tracked.has(npdes) ? { projectKey: tracked.get(npdes), list24h: [] } : null),
  'maximum-limits': ({ npdes }) => {
    const p = permits.get(npdes);
    const seen = new Map();
    for (const l of p ? p.limits : []) if (!l.monthlyAvg && /(DAILY|INST)\s*(MX|MAX)/i.test(l.statDesc) && !seen.has(l.parameter)) seen.set(l.parameter, { parameter: l.parameter, name: l.name, statDesc: l.statDesc });
    return [...seen.values()];
  },
  track: ({ npdes }) => { tracked.set(npdes, `${npdes.slice(0, 2)}${npdes.slice(-5)}`); return { projectKey: tracked.get(npdes) }; },
  'rule-book': () => ({ books: RULE_BOOKS, snapshot: index }),
  'add-report': ({ npdes, rows }) => {
    const p = permits.get(npdes);
    const r = reports[npdes];
    const use = rows || r.rows.map((v) => ({ limitId: r.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8] }));
    const a = assessReport(p, use, []);
    const key = tracked.get(npdes);
    const created = [{ key: `${key}-2`, kind: 'report' }, ...a.groups.map((g, i) => ({ key: `${key}-${i + 3}`, kind: 'over' }))];
    return { npdes, month: a.month, values: use.length, before: a.before, after: a.after, over: a.over.length, investigations: a.groups.length, created, projectKey: key };
  },
  'issue-item': () => MOCK_ITEMS[params.get('item') || 'report'],
  'set-cause': () => ({}),
  packet: () => ({ filename: 'packet.html', html: '<p>packet</p>' }),
  audit: () => ({ filename: 'audit.json', json: '[]' }),
};

export async function invoke(name, payload = {}) {
  const h = handlers[name];
  if (!h) throw new Error(`mock bridge: no resolver ${name}`);
  return structuredClone(await h(payload));
}

export const view = {
  async getContext() {
    return { moduleKey, siteUrl: 'https://example.atlassian.net', extension: { type: moduleKey, issue: params.get('issue') ? { key: params.get('issue') } : undefined } };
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
