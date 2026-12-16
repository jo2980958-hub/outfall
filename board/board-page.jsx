// The gauge board: every permit, sorted by how many bad months stand between it and EPA's flag.
import { useMemo, useState } from 'preact/hooks';
import './board-page.css';
import { StaffGauge } from '../strip/staff-gauge.jsx';
import { titleCase, pollutantName, monthsPhrase, quarterLabel } from '../strip/words.js';
import { NO_DATA } from '../engine/window.js';

const EPA_WORDS = {
  E: 'flagged (effluent)', X: 'flagged (effluent)', D: 'late report', S: 'schedule', T: 'schedule',
  N: 'violation, not flagged', V: 'violation, not flagged', R: 'resolved', P: 'resolved, pending', Q: 'resolved, pending', U: 'not determined', C: 'in compliance',
};

/**
 * @param {{ rows: any[], onOpen: (npdes: string) => void, onTrack?: (npdes: string) => void, tracking?: string }} props
 */
export function BoardPage({ rows, onOpen, onTrack, tracking }) {
  const [filter, setFilter] = useState('near');
  const [state, setState] = useState('all');
  const counts = useMemo(() => ({
    met: rows.filter((r) => r.monthsToFlag === 0).length,
    one: rows.filter((r) => r.monthsToFlag === 1).length,
  }), [rows]);
  const shown = rows.filter((r) => (filter === 'near' ? r.monthsToFlag <= 1 : true) && (state === 'all' || r.state === state));

  return (
    <section class="board" aria-labelledby="board-title">
      <header class="board-head">
        <h1 id="board-title">
          {counts.one === 0 && counts.met === 0
            ? 'No permit is within one month of EPA’s flag.'
            : <>Today: <span class="num">{counts.one}</span> {counts.one === 1 ? 'permit is' : 'permits are'} one bad month from EPA’s flag, and <span class="num">{counts.met}</span> already meet EPA’s arithmetic.</>}
        </h1>
        <p class="board-sub">Sorted by months to EPA’s flag, worst first. Two bad months away is the floor for any limit with a far-over line: two very bad months can flag anyone.</p>
      </header>
      <div class="board-filters">
        <div role="radiogroup" aria-label="Which permits" class="seg">
          <button role="radio" aria-checked={filter === 'near'} onClick={() => setFilter('near')}>One month or less</button>
          <button role="radio" aria-checked={filter === 'all'} onClick={() => setFilter('all')}>All permits</button>
        </div>
        <div role="radiogroup" aria-label="State" class="seg">
          {['all', 'OH', 'PA'].map((s) => (
            <button role="radio" aria-checked={state === s} onClick={() => setState(s)}>{s === 'all' ? 'Both states' : s === 'OH' ? 'Ohio' : 'Pennsylvania'}</button>
          ))}
        </div>
      </div>
      <ol class="board-list">
        {shown.map((r) => (
          <li class={`board-row mtf-${Math.min(r.monthsToFlag, 2)}`}>
            <StaffGauge months={r.monthsToFlag} />
            <div class="board-who">
              <button class="board-name" onClick={() => onOpen(r.npdes)}>{titleCase(r.name)}</button>
              <span class="board-where">{[r.city, r.state].filter(Boolean).join(', ')} · <span class="num">{r.npdes}</span></span>
            </div>
            <div class="board-why">
              <b class={`board-count c-${Math.min(r.monthsToFlag, 2)}`}>{monthsPhrase(r.monthsToFlag)}</b>
              {r.monthsToFlag !== NO_DATA && r.driverName ? <span>{pollutantName(r.driverName)}, outfall {r.driverOutfall}</span> : null}
            </div>
            <div class="board-epa">
              <span class={`epa-code${r.epaLastFlag === 'E' || r.epaLastFlag === 'X' ? ' epa-flag' : ''}`} title={`EPA quarterly code ${r.epaLastFlag || 'none'}`}>
                EPA: {EPA_WORDS[r.epaLastFlag] || 'no code'}
              </span>
              {r.epaLastQuarter ? <span class="board-q">{quarterLabel(r.epaLastQuarter)}</span> : null}
            </div>
            <div class="board-act">
              {r.projectKey
                ? <span class="board-tracked">Tracked in <b class="num">{r.projectKey}</b></span>
                : onTrack && <button class="btn" disabled={Boolean(tracking)} onClick={() => onTrack(r.npdes)}>{tracking === r.npdes ? 'Setting up…' : 'Track in Jira'}</button>}
            </div>
          </li>
        ))}
      </ol>
      {shown.length === 0 && <p class="board-none">Nothing in this view. Switch to “All permits” to see the rest.</p>}
    </section>
  );
}
