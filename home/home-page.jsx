// The Outfall page in Jira: which permits are close to an EPA flag, and one permit in detail.
import { useEffect, useState } from 'preact/hooks';
import './home-page.css';
import { call, subscribe } from '../ui/api.js';
import { Icon, Message } from '../ui/icons.jsx';
import { PermitsPage } from '../board/board-page.jsx';
import { CasebookPage } from '../casebook/casebook-page.jsx';
import { AccuracyDrawer } from '../scoring/scoring-page.jsx';
import { monthLabel } from '../strip/words.js';
import { monthIndex } from '../engine/calendar.js';

export const WALKTHROUGH = { npdes: 'PA0026239', list24h: ['74055'] };
const WELCOME_KEY = 'outfall.welcome.dismissed';

export function HomePage() {
  const [tab, setTab] = useState('permits');
  const [progress, setProgress] = useState(/** @type {any} */ (null));
  const [board, setBoard] = useState(/** @type {any[] | null} */ (null));
  const [focus, setFocus] = useState(/** @type {{ npdes: string, month?: string } | null} */ (null));
  const [version, setVersion] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [welcome, setWelcome] = useState(() => {
    try { return localStorage.getItem(WELCOME_KEY) !== '1'; } catch { return true; }
  });
  // the dismissal is kept per person in the app's storage, so it survives browsers and devices
  useEffect(() => { call('prefs').then((p) => { if (p && p.welcomeDismissed) setWelcome(false); }).catch(() => {}); }, []);

  useEffect(() => {
    let live = true;
    let poll = 0;
    const tick = async () => {
      try {
        let p = await call('progress');
        if (p.state === 'empty') p = await call('start-seed');
        if (!live) return;
        setProgress(p);
        if (p.state !== 'loaded') poll = window.setTimeout(tick, 1500);
      } catch (e) {
        if (live) setProgress({ state: 'error', error: String(e.message || e) });
      }
    };
    tick();
    const off = subscribe('outfall-seed', (p) => live && setProgress(p));
    const offBoard = subscribe('outfall-board', () => live && setVersion((v) => v + 1));
    return () => { live = false; window.clearTimeout(poll); off.then((f) => f()); offBoard.then((f) => f()); };
  }, []);

  const loaded = progress?.state === 'loaded';
  useEffect(() => { if (loaded) call('board').then(setBoard); }, [loaded, version]);

  const dismissWelcome = () => {
    setWelcome(false);
    try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* private mode */ }
    call('set-prefs', { welcomeDismissed: true }).catch(() => {});
  };
  const openPermit = (npdes, month) => { setFocus({ npdes, month }); setTab('permits'); };
  const walkthrough = () => { dismissWelcome(); openPermit(WALKTHROUGH.npdes); };

  return (
    <div class="home">
      <header class="home-bar">
        <div class="brand">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="var(--o-river)" /><path d="M7 8h7a3 3 0 013 3v5" stroke="var(--o-inverse)" stroke-width="2" fill="none" stroke-linecap="round" /><path d="M15 15l2 2 2-2" stroke="var(--o-inverse)" stroke-width="2" fill="none" stroke-linecap="round" /></svg>
          <span class="h-medium">Outfall</span>
        </div>
        <nav class="tabs" role="tablist" aria-label="Outfall">
          <button role="tab" id="tab-permits" aria-selected={tab === 'permits'} aria-controls="panel-permits" onClick={() => setTab('permits')}>Permits</button>
          <button role="tab" id="tab-examples" aria-selected={tab === 'examples'} aria-controls="panel-examples" onClick={() => setTab('examples')}>Examples</button>
        </nav>
        <div class="bar-end">
          {progress?.through && <span class="subtlest">EPA records through {monthLabel(monthIndex(progress.through))}</span>}
          <button class="btn btn-subtle" onClick={() => setDrawer(true)}>How accurate is this?</button>
        </div>
      </header>

      {welcome && loaded && (
        <div class="welcome" role="region" aria-label="Welcome">
          <Icon name="info" size={20} class="welcome-icon" />
          <p>Outfall counts how close each permit is to an EPA flag, from EPA’s own monthly records.</p>
          <button class="btn" onClick={walkthrough}>Try it on a real plant</button>
          <button class="btn btn-subtle welcome-close" onClick={dismissWelcome} aria-label="Dismiss the welcome"><Icon name="close" size={16} /></button>
        </div>
      )}

      {progress && progress.state !== 'loaded' && progress.state !== 'error' && (
        <div class="seed" role="status">
          <p class="h-small">Loading EPA records for {progress.permits} permits</p>
          <progress max={progress.total} value={progress.done} aria-label="EPA records loaded" />
          <p class="subtlest num">{progress.done} of {progress.total} parts. This happens once, on a new site.</p>
        </div>
      )}
      {progress?.state === 'error' && <div class="home-welcome"><Message tone="danger" title="Outfall couldn't read its records">{progress.error} Reload the page; if it keeps happening, reinstall the app from Apps → Manage apps.</Message></div>}

      <main id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} class="home-main">
        {tab === 'permits' && (
          <PermitsPage rows={board} focus={focus} onFocus={setFocus} version={version} onChanged={() => setVersion((v) => v + 1)} ready={Boolean(progress?.casebookReady || loaded)} />
        )}
        {tab === 'examples' && <CasebookPage onOpen={openPermit} />}
      </main>

      {drawer && <AccuracyDrawer onClose={() => setDrawer(false)} />}
    </div>
  );
}

export { Icon };
