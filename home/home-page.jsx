// The Outfall global page: the strip first, then the board, the casebook and the scoring.
import { useEffect, useState } from 'preact/hooks';
import './home-page.css';
import { call, subscribe } from '../ui/api.js';
import { StripPage } from '../strip/strip-page.jsx';
import { BoardPage } from '../board/board-page.jsx';
import { CasebookPage } from '../casebook/casebook-page.jsx';
import { ScoringPage } from '../scoring/scoring-page.jsx';
import { monthLabel } from '../strip/words.js';
import { monthIndex } from '../engine/calendar.js';

export const CASEBOOK_FIRST = { npdes: 'OH0026026', month: '2025-09' };

const TABS = [
  ['strip', 'Strip'],
  ['board', 'Board'],
  ['casebook', 'Casebook'],
  ['scoring', 'Against EPA'],
];

export function HomePage() {
  const [tab, setTab] = useState('strip');
  const [progress, setProgress] = useState(/** @type {any} */ (null));
  const [focus, setFocus] = useState(CASEBOOK_FIRST);
  const [board, setBoard] = useState(/** @type {any[]} */ ([]));
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    let poll = 0;
    const tick = async () => {
      const p = await call('progress');
      if (!live) return;
      setProgress(p);
      if (p.state === 'empty') { setProgress(await call('start-seed')); }
      if (p.state !== 'loaded') poll = window.setTimeout(tick, 1500);
    };
    tick();
    const off = subscribe('outfall-seed', (p) => live && setProgress(p));
    return () => { live = false; window.clearTimeout(poll); off.then((f) => f()); };
  }, []);

  const ready = progress && (progress.state === 'loaded' || progress.casebookReady);
  const loaded = progress && progress.state === 'loaded';

  useEffect(() => {
    if (loaded) call('board').then(setBoard);
  }, [loaded, version]);

  // a report added anywhere (this tab, another user) moves the board and the open strip
  useEffect(() => {
    const off = subscribe('outfall-board', () => setVersion((v) => v + 1));
    return () => { off.then((f) => f()); };
  }, []);

  const openStrip = (npdes, month) => { setFocus({ npdes, month }); setTab('strip'); };

  return (
    <div class="home">
      <header class="home-bar">
        <p class="wordmark">Outfall</p>
        <nav class="tabs" role="tablist" aria-label="Outfall">
          {TABS.map(([id, label]) => (
            <button role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} class="tab" onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
        {progress && <p class="home-through">EPA records through <span class="num">{monthLabel(monthIndex(progress.through))}</span></p>}
      </header>
      {progress && progress.state !== 'loaded' && (
        <div class="seed" role="status">
          <span>Loading EPA records for {progress.permits} permits: <span class="num">{progress.done} of {progress.total}</span></span>
          <progress max={progress.total} value={progress.done} aria-label="EPA records loaded" />
        </div>
      )}
      <main id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {!ready && <p class="home-wait">Loading the casebook permits first. This takes a few seconds on a new site.</p>}
        {ready && tab === 'strip' && (
          <StripPage npdes={focus.npdes} startMonth={focus.month} permits={board} version={version} onChanged={() => setVersion((v) => v + 1)} onPermit={(n) => setFocus({ npdes: n, month: undefined })} />
        )}
        {ready && tab === 'board' && (loaded ? <BoardPage rows={board} onOpen={(n) => openStrip(n)} /> : <p class="home-wait">The board opens when all {progress.total} chunks are in.</p>)}
        {ready && tab === 'casebook' && <CasebookPage onOpen={openStrip} />}
        {ready && tab === 'scoring' && <ScoringPage />}
      </main>
    </div>
  );
}
