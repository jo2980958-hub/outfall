// Permits: the list of permits close to an EPA flag, worst first, with one permit open beside it.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './board-page.css';
import { StripPage } from '../strip/strip-page.jsx';
import { titleCase, pollutantName, statusLozenge, quarterPlain } from '../strip/words.js';
import { Icon } from '../ui/icons.jsx';

const FLAGGED = new Set(['E', 'X']);

/**
 * @param {{ rows: any[] | null, focus: { npdes: string, month?: string } | null, onFocus: (f: any) => void,
 *   version: number, onChanged: () => void, ready: boolean }} props
 */
export function PermitsPage({ rows, focus, onFocus, version, onChanged, ready }) {
  const [filter, setFilter] = useState('close');
  const [state, setState] = useState('all');
  const [query, setQuery] = useState('');
  const detailRef = useRef(/** @type {HTMLDivElement | null} */ (null));

  const counts = useMemo(() => {
    const r = rows || [];
    return { met: r.filter((x) => x.monthsToFlag === 0).length, one: r.filter((x) => x.monthsToFlag === 1).length, all: r.length };
  }, [rows]);
  const q = query.trim().toLowerCase();
  const shown = (rows || []).filter((r) => (filter === 'close' ? r.monthsToFlag <= 1 : true)
    && (state === 'all' || r.state === state)
    && (!q || `${r.name} ${r.city} ${r.npdes}`.toLowerCase().includes(q)));

  // open the worst permit by default on wide screens, so the page is never half empty
  const selected = focus?.npdes || (rows && rows[0]?.npdes) || '';
  useEffect(() => {
    if (focus && detailRef.current && window.matchMedia('(max-width: 1023px)').matches) detailRef.current.scrollIntoView({ block: 'start' });
  }, [focus?.npdes]);

  const close = counts.met + counts.one;
  return (
    <div class={`permits${focus ? ' has-focus' : ''}`}>
      <section class="permits-list" aria-labelledby="permits-title">
        <header class="permits-head">
          {rows ? (
            <>
              <h1 id="permits-title" class="h-xlarge"><span class="num">{close}</span> of <span class="num">{counts.all}</span> permits are close to an EPA flag</h1>
              <p class="subtle"><span class="num">{counts.one}</span> are one bad month away. <span class="num">{counts.met}</span> have a flag due: the six months EPA counts already hold enough breaches.</p>
            </>
          ) : (
            <>
              <h1 id="permits-title" class="h-xlarge">Permits</h1>
              <div class="skeleton" style={{ height: '16px', width: '60%' }} />
            </>
          )}
        </header>
        <div class="permits-tools">
          <div role="radiogroup" aria-label="Which permits" class="seg">
            <button role="radio" aria-checked={filter === 'close'} onClick={() => setFilter('close')}>Close to a flag <span class="num">{close}</span></button>
            <button role="radio" aria-checked={filter === 'all'} onClick={() => setFilter('all')}>All <span class="num">{counts.all}</span></button>
          </div>
          <label class="field">
            <span class="visually-hidden">State</span>
            <select value={state} onChange={(e) => setState(e.currentTarget.value)}>
              <option value="all">Ohio and Pennsylvania</option>
              <option value="OH">Ohio</option>
              <option value="PA">Pennsylvania</option>
            </select>
          </label>
          <label class="field field-search">
            <span class="visually-hidden">Find a permit</span>
            <input type="search" placeholder="Find a permit or town" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
          </label>
        </div>
        {!rows && <ListSkeleton />}
        {rows && (
          <ul class="permit-rows" aria-label="Permits">
            {shown.map((r) => {
              const lz = statusLozenge(r.monthsToFlag);
              const isSel = r.npdes === selected;
              return (
                <li>
                  <button class={`permit-row${isSel ? ' is-selected' : ''}`} aria-current={isSel ? 'true' : undefined} onClick={() => onFocus({ npdes: r.npdes })}>
                    <span class="pr-main">
                      <span class="pr-name">{titleCase(r.name)}</span>
                      <span class="subtlest">{[r.city, r.state].filter(Boolean).join(', ')} · <span class="num">{r.npdes}</span></span>
                    </span>
                    <span class="pr-side">
                      <span class={`lozenge lozenge-${lz.tone}`}>{lz.text}</span>
                      {r.monthsToFlag <= 1 && r.driverName ? <span class="subtlest">{pollutantName(r.driverName)}</span> : null}
                      {FLAGGED.has(r.epaLastFlag) ? <span class="subtlest pr-epa">EPA flagged {quarterPlain(r.epaLastQuarter)}</span> : null}
                    </span>
                    {r.projectKey ? <span class="pr-jira subtlest">In Jira · {r.projectKey}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {rows && shown.length === 0 && (
          <div class="permits-empty">
            <p class="h-small">No permits match</p>
            <p class="subtle">Clear the search or switch to All to see every permit.</p>
            <button class="btn" onClick={() => { setQuery(''); setFilter('all'); setState('all'); }}>Show all permits</button>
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
