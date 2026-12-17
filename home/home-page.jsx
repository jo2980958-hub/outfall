// The Outfall page in Jira: your permits and how close each is to an EPA flag, one permit in detail.
import { useEffect, useState } from 'preact/hooks';
import './home-page.css';
import { call, subscribe } from '../ui/api.js';
import { Icon, Message } from '../ui/icons.jsx';
import { PermitsPage } from '../board/board-page.jsx';
import { CasebookPage } from '../casebook/casebook-page.jsx';
import { AccuracyDrawer } from '../scoring/scoring-page.jsx';
import { monthLabel } from '../strip/words.js';
import { monthIndex } from '../engine/calendar.js';

export function HomePage() {
  const [view, setView] = useState(/** @type {'permits' | 'examples'} */ ('permits'));
  const [progress, setProgress] = useState(/** @type {any} */ (null));
  const [board, setBoard] = useState(/** @type {any[] | null} */ (null));
  const [focus, setFocus] = useState(/** @type {{ npdes: string, month?: string } | null} */ (null));
  const [version, setVersion] = useState(0);
  const [drawer, setDrawer] = useState(false);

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
  const [boardError, setBoardError] = useState('');
  useEffect(() => {
    if (loaded) call('board').then((b) => { setBoard(b); setBoardError(''); }).catch((e) => setBoardError(e?.message || String(e)));
  }, [loaded, version]);

  const openPermit = (npdes, month) => { setFocus({ npdes, month }); setView('permits'); setDrawer(false); };
  const examples = () => { setDrawer(false); setView('examples'); };

  return (
    <div class="home">
      <header class="home-bar">
        <div class="brand">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="var(--o-river)" /><path d="M7 8h7a3 3 0 013 3v5" stroke="var(--o-inverse)" stroke-width="2" fill="none" stroke-linecap="round" /><path d="M15 15l2 2 2-2" stroke="var(--o-inverse)" stroke-width="2" fill="none" stroke-linecap="round" /></svg>
          <span class="h-medium">Outfall</span>
        </div>
        {view === 'examples' && <button class="btn btn-subtle" onClick={() => setView('permits')}><Icon name="back" size={16} /> Permits</button>}
        <div class="bar-end">
          {loaded && progress.through && <span class="subtlest">EPA records through {monthLabel(monthIndex(progress.through))}</span>}
          <button class="btn btn-subtle" onClick={() => setDrawer(true)}>How accurate is this?</button>
        </div>
      </header>

      {progress && progress.state !== 'loaded' && progress.state !== 'error' && (
        <div class="seed" role="status">
          <p class="h-small">Loading EPA’s records for {progress.permits} permits</p>
          <progress max={progress.total} value={progress.done} aria-label="EPA records loaded" />
          <p class="subtlest">This happens once, on a new site, and takes under a minute.</p>
        </div>
      )}
      {progress?.state === 'error' && <div class="home-welcome"><Message tone="danger" title="Outfall couldn't read its records">{progress.error} Reload the page; if it keeps happening, reinstall the app from Apps → Manage apps.</Message></div>}

      {boardError && (
        <div class="home-welcome">
          <Message tone="danger" title="Outfall couldn't load the permits just now">
            <p>{boardError}</p>
            <button class="btn btn-subtle" onClick={() => { setBoardError(''); setVersion((v) => v + 1); }}>Try again</button>
          </Message>
        </div>
      )}
      <main class="home-main">
        {view === 'permits' && (
          <PermitsPage rows={board} focus={focus} onFocus={setFocus} version={version} onChanged={() => setVersion((v) => v + 1)}
            ready={Boolean(progress?.casebookReady || loaded)} onExamples={examples} />
        )}
        {view === 'examples' && <CasebookPage onOpen={openPermit} />}
      </main>

      {drawer && <AccuracyDrawer onClose={() => setDrawer(false)} onExamples={examples} />}
    </div>
  );
}
