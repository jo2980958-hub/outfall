// The Six-Month Strip: one permit, one month, every monthly-average limit against the
// six-month window EPA counts. The first screen a judge or a compliance lead sees.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './strip-page.css';
import { call } from '../ui/api.js';
import { prepare, stripAt, nextEpaFlag, leadBefore } from './strip-model.js';
import { StripCell } from './strip-cell.jsx';
import { TrackPanel } from '../tracking/track-panel.jsx';
import { StaffGauge } from './staff-gauge.jsx';
import { titleCase, pollutantName, formatValue, monthsPhrase, stripSentence, monthLabel, quarterLabel } from './words.js';
import { monthIndex } from '../engine/calendar.js';
import { NO_DATA } from '../engine/window.js';

const LIMIT_WORDS = { '<=': 'at most', '=': 'at most', '<': 'below', '>=': 'at least', '>': 'above' };

/**
 * @param {{ npdes: string, startMonth?: string, onPermit?: (npdes: string) => void, permits?: any[], version?: number, onChanged?: () => void }} props
 */
export function StripPage({ npdes, startMonth, onPermit, permits = [], version = 0, onChanged = () => {} }) {
  const [permit, setPermit] = useState(/** @type {any} */ (null));
  const [error, setError] = useState('');
  const [month, setMonth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const timer = useRef(0);

  useEffect(() => {
    let live = true;
    setPermit(null); setError('');
    call('permit', { npdes }).then((p) => {
      if (!live) return;
      if (!p) { setError(`${npdes} is not loaded yet.`); return; }
      setPermit(p);
    }).catch((e) => live && setError(String(e.message || e)));
    return () => { live = false; };
  }, [npdes]);

  // a new report for this permit: refresh in place, keep the page as it is
  useEffect(() => {
    if (!version) return undefined;
    let live = true;
    call('permit', { npdes }).then((p) => { if (live && p) setPermit(p); });
    return () => { live = false; };
  }, [version]);

  const model = useMemo(() => (permit ? prepare(permit) : null), [permit]);

  const shown = useRef({ npdes: '', last: 0, start: '' });
  useEffect(() => {
    if (!model) return;
    const prev = shown.current;
    if (prev.npdes === model.permit.npdes && prev.start === (startMonth || '')) {
      // same permit refreshed: follow a new month only if the strip was on the latest one
      setMonth((m) => (m === prev.last ? model.last : m));
    } else {
      const start = startMonth ? monthIndex(startMonth) : model.last;
      setMonth(Math.min(Math.max(start, model.first + 5), model.last));
    }
    shown.current = { npdes: model.permit.npdes, last: model.last, start: startMonth || '' };
  }, [model, startMonth]);

  useEffect(() => {
    if (!playing || !model) return undefined;
    timer.current = window.setInterval(() => {
      setMonth((m) => {
        if (m >= model.last) { setPlaying(false); return m; }
        return m + 1;
      });
    }, 900);
    return () => window.clearInterval(timer.current);
  }, [playing, model]);

  if (error) return <section class="strip strip-empty"><p>{error}</p></section>;
  if (!model) return <section class="strip strip-empty" aria-busy="true"><p>Opening {npdes}…</p></section>;

  const s = stripAt(model, month);
  const sentence = stripSentence(s);
  const flag = nextEpaFlag(model, month);
  const lead = flag ? leadBefore(model, flag.yq) : 0;
  const rows = showAll ? s.rows : s.rows.slice(0, 6);
  const p = model.permit;
  const play = () => {
    if (month >= model.last) setMonth(model.first + 5);
    setPlaying(!playing);
  };

  return (
    <section class="strip" aria-labelledby="strip-title">
      <header class="strip-head">
        <div class="strip-id">
          <h1 id="strip-title">{titleCase(p.name)}</h1>
          <p class="strip-meta">
            {[p.city, p.state].filter(Boolean).join(', ')} · <span class="num">{p.npdes}</span> · {p.major ? 'major' : 'minor'} {p.facilityType === 'POTW' ? 'municipal plant' : 'industrial discharger'}
            {p.water ? <> · discharges to {titleCase(p.water)}</> : null}
          </p>
        </div>
        <button class="btn strip-jira" onClick={() => document.getElementById('track-title')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>Jira for this permit ↓</button>
        {permits.length > 0 && (
          <label class="strip-pick">
            <span>Permit</span>
            <select value={p.npdes} onChange={(e) => onPermit && onPermit(e.currentTarget.value)}>
              {permits.map((x) => <option value={x.npdes}>{x.npdes} · {titleCase(x.name)}</option>)}
            </select>
          </label>
        )}
      </header>

      <div class={`strip-sentence tone-${sentence.tone}`} aria-live="polite">
        <StaffGauge months={s.monthsToFlag} size="large" />
        <div>
          <p class="strip-when num">End of {monthLabel(month)}</p>
          <p class="strip-says">{sentence.text}</p>
          {flag && (
            <p class="strip-epa">
              EPA flagged this plant in <b>{quarterLabel(flag.yq)}</b>.
              {lead > 0 ? <> Outfall showed one month or less to go for the {lead} {lead === 1 ? 'month' : 'months'} before that quarter began.</> : null}
            </p>
          )}
        </div>
      </div>

      <Timeline model={model} month={month} onMonth={(m) => { setPlaying(false); setMonth(m); }} />

      <div class="strip-controls" role="group" aria-label="Step through the months">
        <button class="btn" onClick={() => { setPlaying(false); setMonth(Math.max(model.first + 5, month - 1)); }} disabled={month <= model.first + 5}>
          ← Previous month
        </button>
        <button class="btn btn-primary" onClick={play} aria-pressed={playing}>{playing ? 'Pause' : 'Play the months'}</button>
        <button class="btn" onClick={() => { setPlaying(false); setMonth(Math.min(model.last, month + 1)); }} disabled={month >= model.last}>
          Next month →
        </button>
      </div>

      <div class="strip-table" role="table" aria-label={`Monthly-average limits, six months to ${monthLabel(month)}`}>
        <div class="strip-row strip-row-head" role="row">
          <span role="columnheader" class="col-limit">Limit (monthly average)</span>
          {s.rows[0] && s.rows[0].cells.map((c) => <span role="columnheader" class="col-month num">{monthLabel(c.month).replace(' 20', ' ’')}</span>)}
          <span role="columnheader" class="col-count">Months to EPA flag</span>
        </div>
        {rows.map((r) => (
          <div class={`strip-row row-mtf-${Math.min(r.monthsToFlag, 2)}`} role="row">
            <span role="cell" class="col-limit">
              <b>{pollutantName(r.limit.name)}</b>
              <small>
                outfall {r.limit.outfall} · {LIMIT_WORDS[r.limit.qualifier] || ''} <span class="num">{formatValue(r.limit.limit)}</span> {r.limit.unit}
                {r.farLine !== null ? <> · far over at <span class="num">+{r.farLine}%</span></> : null}
              </small>
            </span>
            {r.cells.map((c) => <span role="cell" class="col-month"><StripCell cell={c} limit={r.limit} farLine={r.farLine} /></span>)}
            <span role="cell" class="col-count">
              <StaffGauge months={r.monthsToFlag} max={r.farLine === null ? 4 : 2} />
              <span class={`count count-${Math.min(r.monthsToFlag, 2)}`}>{monthsPhrase(r.monthsToFlag)}</span>
            </span>
          </div>
        ))}
        {s.rows.length === 0 && <p class="strip-none">No monthly-average results in this window.</p>}
      </div>
      {s.rows.length > 6 && (
        <button class="btn btn-quiet" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
          {showAll ? 'Show the six closest limits' : `Show all ${s.rows.length} limits`}
        </button>
      )}

      <Legend />
      <TrackPanel npdes={p.npdes} permit={p} onChanged={onChanged} />
    </section>
  );
}

/** Months to flag across the whole record, with EPA's flagged quarters underneath. */
function Timeline({ model, month, onMonth }) {
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  useEffect(() => {
    const el = ref.current?.querySelector('.tl-now');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [month]);
  return (
    <figure class="timeline" aria-label="Months to EPA flag, month by month, with the quarters EPA flagged">
      <div class="tl-scroll" ref={ref}>
        <div class="tl-months">
          {model.timeline.map((t) => {
            const n = t.monthsToFlag;
            const cls = n === 0 ? 'tl-0' : n === 1 ? 'tl-1' : n === NO_DATA ? 'tl-x' : 'tl-2';
            const usable = t.month >= model.first + 5;
            return (
              <button
                class={`tl-m ${cls}${t.month === month ? ' tl-now' : ''}`}
                disabled={!usable}
                aria-current={t.month === month ? 'date' : undefined}
                aria-label={`${monthLabel(t.month)}: ${monthsPhrase(n)}`}
                title={`${monthLabel(t.month)}: ${monthsPhrase(n)}`}
                onClick={() => onMonth(t.month)}
              >
                <span class="tl-bar" />
              </button>
            );
          })}
        </div>
        <div class="tl-years" aria-hidden="true" style={{ '--n': model.timeline.length }}>
          {model.timeline.filter((t) => t.month % 12 === 0 || t.month === model.first).map((t) => (
            <span class="tl-year num" style={{ gridColumn: `${t.month - model.first + 1} / span 6` }}>{monthLabel(t.month)}</span>
          ))}
        </div>
        <div class="tl-quarters" aria-hidden="true" style={{ '--n': model.timeline.length }}>
          {model.quarters.map((q) => (
            <span class={`tl-q${q.epaFlag ? ' tl-q-flag' : ''}`} style={{ gridColumn: `${q.start - model.first + 1} / span 3` }}>
              {q.epaFlag ? 'EPA flag' : ''}
            </span>
          ))}
        </div>
      </div>
      <figcaption class="tl-key">
        <span><i class="sw sw-0" /> arithmetic met</span>
        <span><i class="sw sw-1" /> one month away</span>
        <span><i class="sw sw-2" /> clear</span>
        <span><i class="sw sw-epa" /> quarter <span class="term" title="EPA's quarterly code E or X: significant noncompliance with an effluent limit (40 CFR 123.45).">EPA flagged</span></span>
      </figcaption>
    </figure>
  );
}

function Legend() {
  return (
    <aside class="strip-legend" aria-label="How to read a cell">
      <svg viewBox="0 0 120 40" width="120" height="40" aria-hidden="true">
        <line class="cell-limit" x1="0" x2="120" y1="26" y2="26" />
        <line class="cell-far" x1="0" x2="120" y1="12" y2="12" />
      </svg>
      <p>
        <b class="lg-limit">Solid line</b>: the permit limit. <b class="lg-far">Dashed line</b>: far over the limit
        (<span class="term" title="Technical review criteria, 40 CFR 123.45 Appendix A: 1.4 times the limit for Group I pollutants, 1.2 times for Group II.">40% or 20% over</span>).
        Two keys under each value: <b>left</b> is Outfall's reading, <b>right</b> is the mark EPA put on that value
        in its own records (<span class="term" title="ICIS-NPDES violation code E90: effluent limit exceedance.">code E90</span>). A dashed box means the two disagree.
      </p>
    </aside>
  );
}
