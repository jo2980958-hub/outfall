// Stand-in for @forge/bridge outside Jira (vite --mode mock). Serves the same bundled EPA
// snapshot the app loads into Forge SQL, through the same resolver names.
import { statusOf } from '../../permits/status.js';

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

const handlers = {
  progress: () => ({ state: loaded >= index.chunks ? 'loaded' : loaded ? 'loading' : 'empty', done: loaded, total: index.chunks, casebookReady: loaded > 0, through: index.through, permits: index.permits }),
  'start-seed': () => { loaded = 1; return handlers.progress(); },
  permit: ({ npdes }) => permits.get(String(npdes).toUpperCase()) || null,
  board: () => [...permits.values()].map((p) => ({ ...statusOf(p, index.through), name: p.name, city: p.city, state: p.state,
    facilityType: p.facilityType, major: p.major, projectKey: tracked.get(p.npdes) || null }))
    .sort((a, b) => a.monthsToFlag - b.monthsToFlag || a.npdes.localeCompare(b.npdes)),
  'next-report': ({ npdes }) => reports[npdes] || null,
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
      document.documentElement.setAttribute('data-color-mode', params.get('theme') === 'dark' ? 'dark' : 'light');
    },
  },
  async refresh() {},
};

export const router = { async open(url) { console.log('router.open', url); }, async navigate(url) { console.log('router.navigate', url); } };
export const showFlag = (f) => console.log('flag', f);

export const realtime = {
  async subscribeGlobal(channel, cb) { listeners.add(cb); return { unsubscribe() { listeners.delete(cb); } }; },
};
