// One permit: where it stands against EPA's six-month count, what next month must stay under,
// the last six months for every monthly limit, and its history against EPA's own quarterly codes.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './strip-page.css';
import { call } from '../ui/api.js';
import { Icon, Message } from '../ui/icons.jsx';
import { prepare, stripAt, nextEpaFlag, leadBefore } from './strip-model.js';
import { ceilingFor } from './ceiling.js';
import { StripCell } from './strip-cell.jsx';
import { TrackPanel } from '../tracking/track-panel.jsx';
import { titleCase, pollutantName, formatValue, monthsPhrase, stripSentence, monthLabel, quarterPlain, epaCodeWords, statusLozenge, amount, displayScale } from './words.js';
import { monthIndex, fiscalQuarter } from '../engine/calendar.js';
import { NO_DATA } from '../engine/window.js';

const FLAGGED = new Set(['E', 'X']);
const BELOW = { '<=': 'at most', '=': 'at most', '<': 'below', '>=': 'at least', '>': 'above' };

/**
 * @param {{ npdes: string, startMonth?: string, version?: number, onChanged?: () => void }} props
 */
export function StripPage({ npdes, startMonth, version = 0, onChanged = () => {} }) {
  const [permit, setPermit] = useState(/** @type {any} */ (null));
  const [error, setError] = useState('');
  const [month, setMonth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const timer = useRef(0);

  useEffect(() => {
    let live = true;
    setPermit(null); setError(''); setShowAll(false); setPlaying(false);
    call('permit', { npdes }).then((p) => {
      if (!live) return;
      if (!p) { setError(`${npdes} is not in Outfall's records yet. If the records are still loading, wait a few seconds.`); return; }
      setPermit(p);
    }).catch((e) => live && setError(String(e.message || e)));
    return () => { live = false; };
  }, [npdes]);

  // a new report for this permit: refresh in place
  useEffect(() => {
    if (!version) return undefined;
    let live = true;
    call('permit', { npdes }).then((p) => { if (live && p) setPermit(p); }).catch(() => {});
    return () => { live = false; };
  }, [version]);

  const model = useMemo(() => (permit ? prepare(permit) : null), [permit]);

  const shown = useRef({ npdes: '', last: 0, start: '' });
  useEffect(() => {
    if (!model) return;
    const prev = shown.current;
    if (prev.npdes === model.permit.npdes && prev.start === (startMonth || '')) {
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

  if (error) return <Message tone="warning" title="This permit can't be shown">{error}</Message>;
  if (!model || !month) return <div class="detail-skeleton" aria-busy="true"><div class="skeleton" style={{ height: '28px', width: '50%' }} /><div class="skeleton" style={{ height: '120px' }} /></div>;

  const s = stripAt(model, month);
  const sentence = stripSentence(s);
  const p = model.permit;
  const rows = showAll ? s.rows : s.rows.slice(0, 5);
  const lz = statusLozenge(s.monthsToFlag);
  const atLatest = month === model.last;

  return (
    <article class="detail" aria-labelledby="detail-title">
      <header class="detail-head">
        <div>
          <h1 id="detail-title" class="h-xlarge">{titleCase(p.name)}</h1>
          <p class="subtle">
            {[p.city, p.state].filter(Boolean).join(', ')} · <span class="num">{p.npdes}</span> · {p.major ? 'major' : 'minor'} {p.facilityType === 'POTW' ? 'municipal plant' : 'industrial discharger'}
            {p.water ? <> · discharges to {titleCase(p.water)}</> : null}
          </p>
        </div>
      </header>

      <section class={`status status-${sentence.tone}`} aria-live="polite">
        <div class="status-text">
          <p class="status-when"><span class={`lozenge lozenge-${lz.tone}`}>{lz.text}</span> <span class="subtlest">{atLatest ? 'Latest month on record:' : 'Showing'} {monthLabel(month)}</span></p>
          <h2 class="h-large status-says">{sentence.text}</h2>
          <LastCeiling model={model} strip={s} month={month} />
          <Ceiling model={model} strip={s} month={month} />
          <EpaLine model={model} strip={s} month={month} />
        </div>
      </section>

      <TrackPanel npdes={p.npdes} permit={p} onChanged={onChanged} />

      <section class="six" aria-labelledby="six-title">
        <header class="six-head">
          <h2 id="six-title" class="h-medium">Last six months, every monthly limit</h2>
          <p class="six-legend subtlest">
            <span><i class="lg-line lg-limit" /> limit that month</span>
            <span><i class="lg-line lg-far" /> far over the limit</span>
            <span><i class="lg-dot" /> EPA counted the value as over</span>
            <span>n.d. not detected · – no result</span>
          </p>
        </header>
        <div class="six-table" role="table" aria-label={`Monthly limits, six months to ${monthLabel(month)}`}>
          <div class="six-row six-row-head" role="row">
            <span role="columnheader" class="c-limit">Limit</span>
            {s.rows[0] && s.rows[0].cells.map((c) => <span role="columnheader" class="c-month">{monthLabel(c.month).slice(0, 3)}</span>)}
            <span role="columnheader" class="c-count">Status</span>
          </div>
          {rows.map((r) => <LimitRow r={r} />)}
          {s.rows.length === 0 && <p class="subtle six-none">No monthly-limit results in these six months.</p>}
        </div>
        {s.rows.length > 5 && (
          <button class="btn btn-subtle" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
            {showAll ? 'Show the five closest' : `Show all ${s.rows.length} limits`}
          </button>
        )}
      </section>

      <section class="history" aria-labelledby="history-title">
        <header class="history-head">
          <h2 id="history-title" class="h-medium">History</h2>
          <div class="history-controls" role="group" aria-label="Step through the months">
            <button class="btn btn-subtle" onClick={() => { setPlaying(false); setMonth(Math.max(model.first + 5, month - 1)); }} disabled={month <= model.first + 5} aria-label="Previous month">‹ Previous</button>
            <button class="btn" onClick={() => { if (month >= model.last) setMonth(model.first + 5); setPlaying(!playing); }} aria-pressed={playing}>
              <Icon name={playing ? 'pause' : 'play'} size={16} /> {playing ? 'Pause' : 'Replay history'}
            </button>
            <button class="btn btn-subtle" onClick={() => { setPlaying(false); setMonth(Math.min(model.last, month + 1)); }} disabled={month >= model.last} aria-label="Next month">Next ›</button>
          </div>
        </header>
        <Timeline model={model} month={month} onMonth={(m) => { setPlaying(false); setMonth(m); }} />
      </section>
    </article>
  );
}

/** The latest limit in force in the window, in the values' own unit. */
function limitText(r) {
  const seen = r.cells.filter((c) => c.reported);
  const last = seen[seen.length - 1];
  const L = last ? last.limitThen : r.limit.limit;
  const unit = last ? last.unit : r.limit.unit;
  const others = [...new Set(seen.map((c) => c.limitThen).filter((x) => x !== L))];
  const sc = displayScale(L, unit);
  return `${BELOW[r.limit.qualifier] || ''} ${amount(L, unit, L)}${others.length ? ` (${others.map((x) => formatValue(x * sc.factor)).join(', ')} in other months)` : ''}`;
}

function LimitRow({ r }) {
  return (
    <div class={`six-row row-${Math.min(r.monthsToFlag, 2)}`} role="row">
      <span role="cell" class="c-limit">
        <span class="c-name">{pollutantName(r.limit.name)}</span>
        <span class="subtlest">Outfall {r.limit.outfall} · {limitText(r)} · monthly average</span>
      </span>
      {r.cells.map((c) => <span role="cell" class="c-month"><StripCell cell={c} limit={r.limit} farLine={r.farLine} scale={displayScale((r.cells.find((x) => x.reported) || {}).limitThen ?? r.limit.limit, (r.cells.find((x) => x.reported) || {}).unit || r.limit.unit)} /></span>)}
      <span role="cell" class="c-count">
        <span class={`lozenge lozenge-${statusLozenge(r.monthsToFlag).tone}`}>{monthsPhrase(r.monthsToFlag)}</span>
      </span>
    </div>
  );
}

/** What next month must stay under, for the limit driving the count. */
function Ceiling({ model, strip, month }) {
  const r = strip.driver;
  if (!r || strip.monthsToFlag > 1) return null;
  const c = ceilingFor(model.series.get(r.limit.id), r.limit.group, month, r.limit.qualifier, (r.cells.filter((x) => x.reported).pop() || {}).limitThen ?? r.limit.limit);
  const unit = (r.cells.filter((x) => x.reported).pop() || {}).unit || r.limit.unit;
  const name = pollutantName(r.limit.name).toLowerCase().replace(/^e\. coli/, 'E. coli').replace(/^ph$/, 'pH');
  if (c.kind === 'already') return <p class="ceiling">Next month can’t change this: the six months EPA counts already hold enough breaches.</p>;
  if (c.kind === 'none') return null;
  return (
    <div class="ceiling">
      <p>
        To keep the count from completing in {monthLabel(c.next)}, keep the {name} monthly average at outfall {r.limit.outfall} {c.direction} <b class="num">{amount(c.bound, unit, c.bound)}</b>
        {c.kind === 'far' ? ' (the far-over line).' : ' (the limit).'}
      </p>
      <Tally bound={c.bound * displayScale(c.bound, unit).factor} direction={c.direction} unit={displayScale(c.bound, unit).unit} />
    </div>
  );
}

/** Mid-month: from the samples so far, what the rest must average to stay on the right side. */
function Tally({ bound, direction, unit }) {
  const [samples, setSamples] = useState('');
  const [planned, setPlanned] = useState('');
  const vals = samples.split(/[\s,;]+/).map(Number).filter((x) => Number.isFinite(x) && samples.trim() !== '');
  const n = Number(planned);
  let out = '';
  if (vals.length && n > vals.length) {
    const need = (bound * n - vals.reduce((a, b) => a + b, 0)) / (n - vals.length);
    if (direction === 'below') out = need <= 0 ? `Already over: even zeros can’t bring the average under ${formatValue(bound)} ${unit}.` : `The remaining ${n - vals.length} samples must average under ${formatValue(need)} ${unit}.`;
    else out = `The remaining ${n - vals.length} samples must average above ${formatValue(need)} ${unit}.`;
  } else if (vals.length && n && n <= vals.length) {
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    out = `This month’s average is ${formatValue(avg)} ${unit}: ${(direction === 'below' ? avg < bound : avg > bound) ? 'on the right side' : 'past'} the ${formatValue(bound)} ${unit} mark.`;
  }
  return (
    <details class="tally">
      <summary>Check this month’s samples so far</summary>
      <div class="tally-fields">
        <label class="field"><span class="subtlest">Results so far ({unit}, comma separated)</span><input value={samples} onInput={(e) => setSamples(e.currentTarget.value)} placeholder="e.g. 0.9, 1.6" /></label>
        <label class="field"><span class="subtlest">Samples this month</span><input type="number" min="1" max="31" value={planned} onInput={(e) => setPlanned(e.currentTarget.value)} placeholder="e.g. 4" /></label>
      </div>
      {out && <p role="status">{out}</p>}
    </details>
  );
}

/** How the month on screen did against the ceiling the month before set. */
function LastCeiling({ model, strip, month }) {
  const r = strip.driver;
  if (!r || month - 1 < model.first + 5) return null;
  const prevCells = stripAt(model, month - 1).rows.find((x) => x.limit.id === r.limit.id);
  if (!prevCells || prevCells.monthsToFlag !== 1) return null;
  const lastPrev = prevCells.cells.filter((x) => x.reported).pop() || {};
  const c = ceilingFor(model.series.get(r.limit.id), r.limit.group, month - 1, r.limit.qualifier, lastPrev.limitThen ?? r.limit.limit);
  if (c.kind !== 'limit' && c.kind !== 'far') return null;
  const now = r.cells[r.cells.length - 1];
  if (!now || !now.reported) return null;
  const held = c.direction === 'below' ? now.value < c.bound : now.value > c.bound;
  return (
    <p class={`last-ceiling ${held ? 'held' : 'broke'}`}>
      {monthLabel(month)} came in at <b class="num">{amount(now.value, now.unit, c.bound)}</b> against a ceiling of <b class="num">{amount(c.bound, lastPrev.unit || now.unit, c.bound)}</b>{held ? ', so the count stayed open.' : ', completing the count.'}
    </p>
  );
}

/** EPA's own code for the quarter on screen, in plain words, and why it can differ. */
function EpaLine({ model, strip, month }) {
  const yq = fiscalQuarter(month);
  const q = model.quarters.find((x) => x.yq === yq);
  const next = nextEpaFlag(model, month);
  const lead = next ? leadBefore(model, next.yq) : 0;
  const parts = [];
  if (q && q.epa) {
    if (FLAGGED.has(q.epa)) parts.push(<>EPA has flagged {quarterPlain(yq)}.</>);
    else parts.push(<>EPA’s code for {quarterPlain(yq)}: {epaCodeWords(q.epa).replace(/^EPA:? ?/, '').replace(/^EPA /, '')}.</>);
    if (strip.monthsToFlag === 0 && !FLAGGED.has(q.epa)) parts.push(<> The flag is EPA’s decision; here it did not flag the quarter.</>);
    if (strip.monthsToFlag > 0 && FLAGGED.has(q.epa)) parts.push(<> EPA keeps a flag on until the plant is back in compliance; the count above is for the next six months.</>);
  } else if (q) {
    parts.push(<>EPA hasn’t published its code for {quarterPlain(yq)} yet.</>);
  }
  if (next && next.start - month <= 6) {
    parts.push(<> EPA flagged {quarterPlain(next.yq)}{lead > 0 ? `; Outfall showed one month or less to go for the ${lead} ${lead === 1 ? 'month' : 'months'} before it began` : ''}.</>);
  }
  if (!parts.length) return null;
  return <p class="epa-line subtle">{parts}</p>;
}

function Timeline({ model, month, onMonth }) {
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  useEffect(() => {
    // scroll the timeline sideways only; scrollIntoView would also move the page
    const box = ref.current;
    const el = box?.querySelector('.tl-now');
    if (box && el) box.scrollLeft = Math.max(0, el.offsetLeft - box.clientWidth / 2);
  }, [month]);
  const n = model.timeline.length;
  return (
    <figure class="timeline" aria-label="Months to EPA's count, month by month, with the quarters EPA flagged">
      <div class="tl-scroll" ref={ref} tabIndex={0}>
        <div class="tl-grid" style={{ '--n': n }}>
          {model.timeline.map((t) => {
            const k = t.monthsToFlag === NO_DATA ? 'x' : Math.min(t.monthsToFlag, 2);
            const usable = t.month >= model.first + 5;
            return (
              <button
                class={`tl-m tl-${k}${t.month === month ? ' tl-now' : ''}`}
                style={{ gridColumn: t.month - model.first + 1 }}
                disabled={!usable}
                aria-current={t.month === month ? 'date' : undefined}
                aria-label={`${monthLabel(t.month)}: ${monthsPhrase(t.monthsToFlag)}`}
                title={`${monthLabel(t.month)}: ${monthsPhrase(t.monthsToFlag)}`}
                onClick={() => onMonth(t.month)}
              ><span class="tl-bar" /></button>
            );
          })}
          {model.quarters.map((q) => {
            const start = Math.max(1, q.start - model.first + 1);
            const span = Math.min(3, n - start + 1);
            if (span < 1) return null;
            return (
              <span class={`tl-q${q.epaFlag ? ' tl-q-flag' : ''}`} style={{ gridColumn: `${start} / span ${span}` }} title={`${quarterPlain(q.yq)}: ${epaCodeWords(q.epa)}`}>
                {q.epaFlag && span === 3 ? 'EPA' : ''}
              </span>
            );
          })}
          {model.timeline.filter((t) => t.month % 12 === 0 && n - (t.month - model.first) >= 4).map((t) => (
            <span class="tl-year subtlest" style={{ gridColumn: `${t.month - model.first + 1} / span 4` }}>{Math.floor(t.month / 12)}</span>
          ))}
        </div>
      </div>
      <figcaption class="tl-key subtlest">
        <span><i class="sw sw-0" /> Flag due</span>
        <span><i class="sw sw-1" /> 1 bad month away</span>
        <span><i class="sw sw-2" /> Clear</span>
        <span><i class="sw sw-epa" /> EPA flagged that quarter</span>
      </figcaption>
    </figure>
  );
}
