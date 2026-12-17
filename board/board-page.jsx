// Permits: your tracked permits first, then all 300; grouped by what you can do about them, with
// the selected permit open beside the list.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './board-page.css';
import { StripPage } from '../strip/strip-page.jsx';
import { titleCase, amount } from '../strip/words.js';
import { NO_DATA } from '../engine/window.js';
import { Icon } from '../ui/icons.jsx';

export const WALKTHROUGH_NPDES = 'PA0026239';

/** "Ammonia under 1.4 mg/L" for a row one bad month away. */
export function ceilingShort(c) {
  if (!c || (c.kind !== 'limit' && c.kind !== 'far')) return '';
  // keep value and unit together so the unit never wraps onto its own line
  return `${c.pollutant} ${c.direction === 'below' ? 'under' : 'above'} ${amount(c.bound, c.unit).replace(/ /g, '\u00a0')}`;
}

/**
 * @param {{ rows: any[] | null, focus: { npdes: string, month?: string } | null, onFocus: (f: any) => void,
 *   version: number, onChanged: () => void, ready: boolean, onExamples: () => void }} props
 */
export function PermitsPage({ rows, focus, onFocus, version, onChanged, ready, onExamples }) {
  const tracked = useMemo(() => (rows || []).filter((r) => r.projectKey), [rows]);
  const [scope, setScope] = useState(/** @type {'mine' | 'all' | null} */ (null));
  const [state, setState] = useState('all');
  const [query, setQuery] = useState('');
  const [showClear, setShowClear] = useState(false);
  const detailRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const listRef = useRef(/** @type {HTMLDivElement | null} */ (null));

  // your permits when you have some; everything otherwise
  const view = scope || 'mine';
  const q = query.trim().toLowerCase();
  const base = view === 'mine' ? tracked : (rows || []);
  const shown = base.filter((r) => (state === 'all' || r.state === state) && (!q || `${r.name} ${r.city} ${r.npdes}`.toLowerCase().includes(q)));
  const groups = [
    { key: 'one', title: 'One bad month away', rows: shown.filter((r) => r.monthsToFlag === 1) },
    { key: 'due', title: 'Already at EPA’s count', note: 'The six months EPA counts already hold enough breaches for a flag.', rows: shown.filter((r) => r.monthsToFlag === 0) },
    { key: 'clear', title: 'Clear', rows: shown.filter((r) => r.monthsToFlag > 1 && r.monthsToFlag !== NO_DATA) },
    // no monthly results in the six months EPA counts: neither clear nor close, so they get their own group
    { key: 'none', title: 'No recent reports', note: 'No monthly results in the last six months, so there is nothing to count yet.', rows: shown.filter((r) => r.monthsToFlag === NO_DATA) },
  ];
  const all = rows || [];
  const close = all.filter((r) => r.monthsToFlag <= 1).length;

  // default selection: the first permit one bad month away, so next month's ceiling is on screen
  const firstAway = groups[0].rows[0] || groups[1].rows[0] || shown[0];
  // with nothing tracked yet, the walkthrough plant fills the page instead of an empty pane
  const selected = focus?.npdes || firstAway?.npdes || (rows ? WALKTHROUGH_NPDES : '');
  useEffect(() => {
    if (!focus) return;
    if (window.matchMedia('(max-width: 1023px)').matches) detailRef.current?.scrollIntoView({ block: 'start' });
    const row = listRef.current?.querySelector(`[data-npdes="${focus.npdes}"]`);
    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
  }, [focus?.npdes]);

  const pick = (npdes) => onFocus({ npdes });
  const tryIt = () => { setQuery(''); setState('all'); onFocus({ npdes: WALKTHROUGH_NPDES }); };

  return (
    <div class={`permits${focus ? ' has-focus' : ''}`}>
      <section class="permits-list" aria-labelledby="permits-title" ref={listRef}>
        <header class="permits-head">
          {!rows ? (
            <>
              <h1 id="permits-title" class="h-xlarge">Permits</h1>
              <div class="skeleton" style={{ height: '16px', width: '60%' }} />
            </>
          ) : view === 'mine' ? (
            <>
              <h1 id="permits-title" class="h-xlarge">Your permits</h1>
              {tracked.length > 0 && <p class="subtle">{summary(tracked)}</p>}
            </>
          ) : (
            <>
              <h1 id="permits-title" class="h-xlarge"><span class="num">{close}</span> of <span class="num">{all.length}</span> permits are close to an EPA flag</h1>
              <p class="subtle">EPA’s monthly records for {all.length} Ohio and Pennsylvania permits. Find yours, or track any of them in Jira.</p>
            </>
          )}
        </header>
        {rows && (
          <div class="permits-tools">
            <div role="radiogroup" aria-label="Which permits" class="seg">
              <button role="radio" aria-checked={view === 'mine'} onClick={() => setScope('mine')}>Your permits <span class="num">{tracked.length}</span></button>
              <button role="radio" aria-checked={view === 'all'} onClick={() => setScope('all')}>All <span class="num">{all.length}</span></button>
            </div>
            <label class="field field-search">
              <span class="visually-hidden">Find a permit</span>
              <input type="search" placeholder="Plant, town or permit ID" value={query} onInput={(e) => { setQuery(e.currentTarget.value); if (e.currentTarget.value) setScope('all'); }} />
            </label>
            <label class="field">
              <span class="visually-hidden">State</span>
              <select value={state} onChange={(e) => setState(e.currentTarget.value)}>
                <option value="all">Both states</option>
                <option value="OH">Ohio</option>
                <option value="PA">Pennsylvania</option>
              </select>
            </label>
          </div>
        )}
        {!rows && <ListSkeleton />}

        {rows && view === 'mine' && tracked.length === 0 && (
          <div class="first-run">
            <h2 class="h-medium">Find your permit</h2>
            <p class="subtle">Search above by plant name, town or permit ID, then track it in Jira. {selected === WALKTHROUGH_NPDES ? 'Open beside this list: Spring Creek in State College, Pennsylvania, a real plant one bad month from EPA’s count.' : 'Or start with Spring Creek in State College, Pennsylvania: a real plant one bad month from EPA’s count.'}</p>
            {selected !== WALKTHROUGH_NPDES && (
              <div class="first-run-actions">
                <button class="btn btn-primary" onClick={tryIt}>Open Spring Creek</button>
              </div>
            )}
            <button class="btn-link" onClick={onExamples}>See three worked examples</button>
          </div>
        )}
        {rows && view === 'mine' && tracked.length === 0 && (() => {
          const close = all.filter((r) => r.monthsToFlag === 1);
          if (!close.length) return null;
          return (
            <section class="permit-group first-run-preview" aria-labelledby="g-preview">
              <h2 id="g-preview" class="group-title">One bad month away <span class="num subtlest">{close.length}</span></h2>
              <ul class="permit-rows">{close.slice(0, 6).map((r) => <Row r={r} selected={r.npdes === selected} onPick={pick} />)}</ul>
              <button class="btn btn-subtle" onClick={() => setScope('all')}>See all {close.length}</button>
            </section>
          );
        })()}

        {rows && !(view === 'mine' && tracked.length === 0) && (
          <div class="permit-groups">
            {groups.map((g) => {
              if (!g.rows.length) return null;
              const hidden = g.key === 'clear' && !showClear && !q;
              return (
                <section class="permit-group" aria-labelledby={`g-${g.key}`}>
                  <h2 id={`g-${g.key}`} class="group-title">
                    {g.title} <span class="num subtlest">{g.rows.length}</span>
                  </h2>
                  {g.note && <p class="subtlest group-note">{g.note}</p>}
                  {hidden ? (
                    <button class="btn btn-subtle" onClick={() => setShowClear(true)}>Show {g.rows.length} clear permits</button>
                  ) : (
                    <ul class="permit-rows">
                      {g.rows.map((r) => <Row r={r} selected={r.npdes === selected} onPick={pick} />)}
                    </ul>
                  )}
                </section>
              );
            })}
            {shown.length === 0 && (
              <div class="permits-empty">
                <p class="h-small">No permits match</p>
                <p class="subtle">Check the spelling, or search by the NPDES permit ID (for example PA0026239).</p>
                <button class="btn" onClick={() => { setQuery(''); setState('all'); setScope('all'); }}>Show all permits</button>
              </div>
            )}
          </div>
        )}
      </section>
      <section class="permits-detail" ref={detailRef} aria-label="Permit detail">
        {focus && <button class="btn btn-subtle detail-back" onClick={() => { onFocus(null); window.scrollTo(0, 0); }}><Icon name="back" size={16} /> All permits</button>}
        {ready && selected
          ? <StripPage npdes={selected} startMonth={focus?.npdes === selected ? focus.month : undefined} version={version} onChanged={onChanged} />
          : <DetailSkeleton />}
      </section>
    </div>
  );
}

function summary(rows) {
  const one = rows.filter((r) => r.monthsToFlag === 1).length;
  const due = rows.filter((r) => r.monthsToFlag === 0).length;
  if (!rows.length) return 'You aren’t tracking a permit yet.';
  const parts = [];
  if (one) parts.push(`${one} one bad month away`);
  if (due) parts.push(`${due} already at EPA’s count`);
  return parts.length ? `${rows.length} tracked: ${parts.join(', ')}.` : `${rows.length} tracked, all clear.`;
}

function Row({ r, selected, onPick }) {
  const hint = r.monthsToFlag === 1 ? ceilingShort(r.ceiling) : '';
  return (
    <li>
      <button class={`permit-row${selected ? ' is-selected' : ''}`} data-npdes={r.npdes} aria-current={selected ? 'true' : undefined} onClick={() => onPick(r.npdes)}>
        <span class="pr-main">
          <span class="pr-name">{titleCase(r.name)}</span>
          <span class="subtlest">{[r.city, r.state].filter(Boolean).join(', ')} · <span class="num">{r.npdes}</span>{r.projectKey ? <> · in Jira as {r.projectKey}</> : null}</span>
        </span>
        <span class="pr-side">
          {hint && <span class="pr-hint">{hint}</span>}
        </span>
      </button>
    </li>
  );
}

function ListSkeleton() {
  return <div class="permit-rows" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map(() => <div class="skeleton" style={{ height: '56px', margin: '8px 0' }} />)}</div>;
}

function DetailSkeleton() {
  return (
    <div class="detail-skeleton" role="status" aria-busy="true" aria-label="Loading the permit">
      <div class="skeleton" style={{ height: '28px', width: '50%' }} />
      <div class="skeleton" style={{ height: '96px' }} />
      <div class="skeleton" style={{ height: '220px' }} />
    </div>
  );
}
