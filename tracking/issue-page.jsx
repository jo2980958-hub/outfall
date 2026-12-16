// Outfall on a Jira work item. Four kinds of item, four panels:
//   outfall  months to EPA flag, the closest limit and next month's ceiling
//   over     the values over their limit, and the cause with a one-line note
//   24h      the 24-hour report on file: date phoned, date the written report went, reference
//   report   everything the month's sign-off needs on one screen, then the packet
// The glance (outfall-glance) is one line with a lozenge.
import { useEffect, useState } from 'preact/hooks';
import './issue-page.css';
import { call } from '../ui/api.js';
import { Message } from '../ui/icons.jsx';
import { prepare, stripAt } from '../strip/strip-model.js';
import { ceilingFor } from '../strip/ceiling.js';
import { StripCell } from '../strip/strip-cell.jsx';
import { monthsPhrase, statusLozenge, pollutantName, formatValue, epaCodeWords, quarterPlain, monthLabel } from '../strip/words.js';
import { NO_DATA } from '../engine/window.js';

const errorText = (e) => String((e && e.message) || e).replace(/^Error: /, '');
const SIGN = { '<=': 'at most', '<': 'under', '>=': 'at least', '>': 'over' };

/** ECHO's statistic abbreviations in words: "wkly avg" -> "Weekly average". @param {string} stat */
export function statWords(stat) {
  const s = String(stat || '').toLowerCase()
    .replace(/\bwkly\b/, 'weekly').replace(/\bmo\b/, 'monthly').replace(/\bgeo\b/, 'geometric').replace(/\binst\b/, 'instantaneous')
    .replace(/\bavg\b/, 'average').replace(/\b(mx|max)\b/, 'maximum').replace(/\bmn\b|\bmin\b/, 'minimum').replace(/\s+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * One button's loading, success and error states.
 * @returns {[{ busy: boolean, done: string, error: string }, (fn: () => Promise<string | void>) => Promise<void>]}
 */
function useAction() {
  const [state, setState] = useState({ busy: false, done: '', error: '' });
  const run = async (fn) => {
    setState({ busy: true, done: '', error: '' });
    try {
      const done = await fn();
      setState({ busy: false, done: done || '', error: '' });
    } catch (e) {
      setState({ busy: false, done: '', error: errorText(e) });
    }
  };
  return [state, run];
}

/** The line under a button: what happened, in words. */
function Outcome({ state, busyText }) {
  return (
    <p class={`issue-outcome${state.error ? ' issue-outcome-error' : ''}`} role="status" aria-live="polite">
      {state.busy ? busyText : state.error || state.done}
    </p>
  );
}

function Skeleton() {
  return (
    <div class="issue" aria-busy="true">
      <span class="visually-hidden">Reading Outfall’s record…</span>
      <div class="skeleton" style="height:20px;width:60%" />
      <div class="skeleton" style="height:56px" />
      <div class="skeleton" style="height:32px;width:40%" />
    </div>
  );
}

export function IssuePage({ context: ctx }) {
  const [data, setData] = useState(/** @type {any} */ (null));
  const [error, setError] = useState('');
  const compact = ctx.moduleKey === 'outfall-glance';
  const load = () => call('issue-item').then((d) => { setData(d); setError(''); }).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);

  if (error) {
    return (
      <div class="issue">
        <Message tone="danger" title="Outfall could not read this work item" actions={<button class="btn" onClick={() => { setError(''); setData(null); load(); }}>Try again</button>}>
          <p>{error}</p>
        </Message>
      </div>
    );
  }
  if (!data) return compact ? <div class="issue-glance" aria-busy="true"><span class="skeleton" style="height:16px;width:120px;display:block" /></div> : <Skeleton />;
  const it = data.item;
  if (!it) {
    return compact ? null : (
      <div class="issue"><p class="subtle">This work item is not one of Outfall’s. Outfall opens items when a permit is tracked from the Outfall page.</p></div>
    );
  }
  if (it.kind === 'outfall') return compact ? <OutfallGlance item={it} status={data.status} /> : <OutfallPanel item={it} status={data.status} />;
  if (compact) return null;
  if (it.kind === 'over') return <OverPanel data={data} reload={load} />;
  if (it.kind === '24h') return <Report24hPanel data={data} reload={load} />;
  return <ReportPanel data={data} reload={load} />;
}

/* ---------- outfall ---------- */

function OutfallGlance({ item, status }) {
  if (!status || typeof status.monthsToFlag !== 'number') return null;
  const loz = statusLozenge(status.monthsToFlag);
  return (
    <div class="issue-glance">
      <span class={`lozenge lozenge-${loz.tone}`}>{monthsPhrase(status.monthsToFlag)}</span>
      <span class="subtle">Outfall <span class="num">{item.outfall}</span>{status.driver ? <> · closest limit {status.driver}</> : null}</span>
    </div>
  );
}

/**
 * Next month's ceiling for the closest monthly-average limit at this outfall, from the permit's
 * latest month. Null when the permit has nothing to say.
 * @param {any} permit @param {string} outfall
 */
export function outfallCeiling(permit, outfall) {
  const model = prepare(permit);
  if (!model.last) return null;
  const row = stripAt(model, model.last).rows.find((r) => r.limit.outfall === outfall);
  if (!row) return null;
  const last = row.cells[row.cells.length - 1];
  const limit = last?.limitThen ?? row.limit.limit;
  const c = ceilingFor(model.series.get(row.limit.id), row.limit.group, model.last, row.limit.qualifier, limit);
  const name = pollutantName(row.limit.name);
  const next = monthLabel(c.next);
  const unit = last?.unit || row.limit.unit;
  let sentence;
  if (c.kind === 'limit') {
    sentence = `To stay clear in ${next}, keep the ${name} monthly average at outfall ${outfall} ${c.direction === 'below' ? 'at or below' : 'at or above'} ${formatValue(c.bound)} ${unit}.`;
  } else if (c.kind === 'far') {
    sentence = `To stay clear in ${next}, keep the ${name} monthly average at outfall ${outfall} ${c.direction} ${formatValue(c.bound)} ${unit}. `
      + `One more month that far past the ${formatValue(limit)} ${unit} limit completes EPA’s six-month count.`;
  } else if (c.kind === 'already') {
    sentence = `EPA’s six-month count on ${name} at outfall ${outfall} is already met; no ${next} result changes that.`;
  } else {
    sentence = `No single month can complete EPA’s six-month count at outfall ${outfall} in ${next}.`;
  }
  return { name, monthsToFlag: row.monthsToFlag, limit, unit, qualifier: row.limit.qualifier, sentence, kind: c.kind, row };
}

function OutfallPanel({ item, status }) {
  const [permit, setPermit] = useState(/** @type {any} */ (null));
  const [error, setError] = useState('');
  useEffect(() => { call('permit', { npdes: item.npdes }).then(setPermit).catch((e) => setError(errorText(e))); }, [item.npdes]);
  const ceiling = permit ? outfallCeiling(permit, item.outfall) : null;
  const months = typeof status?.monthsToFlag === 'number' ? status.monthsToFlag : ceiling ? ceiling.monthsToFlag : null;
  const loz = months === null ? null : statusLozenge(months);
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">Outfall <span class="num">{item.outfall}</span></h2>
        {months === NO_DATA && <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>}
      </div>
      {months !== null && months !== NO_DATA && (
        <p class={`issue-big issue-tone-${loz.tone}`}>{monthsPhrase(months)}</p>
      )}
      <dl class="issue-facts">
        {ceiling && (
          <>
            <dt>Closest limit</dt>
            <dd>{ceiling.name}, monthly average {SIGN[ceiling.qualifier] || ''} <span class="num">{formatValue(ceiling.limit)}</span> {ceiling.unit}</dd>
          </>
        )}
        {status?.asOf && <><dt>As of</dt><dd>{status.asOf}</dd></>}
        {status?.epaLastFlag && <><dt>EPA’s latest quarter</dt><dd>{epaCodeWords(status.epaLastFlag)}{status.epaQuarter ? ` (${quarterPlain(status.epaQuarter)})` : ''}</dd></>}
      </dl>
      {ceiling && <Message tone={ceiling.kind === 'already' ? 'warning' : 'info'} title="Next month"><p>{ceiling.sentence}</p></Message>}
      {ceiling && (
        <section class="issue-six" aria-label={`${ceiling.name}, last six months`}>
          <h3 class="h-small">{ceiling.name}, last six months</h3>
          <div class="issue-six-cells">
            {ceiling.row.cells.map((c) => <StripCell cell={c} limit={ceiling.row.limit} farLine={ceiling.row.farLine} />)}
          </div>
          <p class="subtlest">Solid line: the limit. Dashed line: far over the limit. “EPA” marks a value EPA counted as over.</p>
        </section>
      )}
      {!permit && !error && <div class="skeleton" style="height:56px" aria-hidden="true" />}
      {error && <p class="issue-outcome issue-outcome-error" role="alert">Could not load the permit: {error}</p>}
    </div>
  );
}

/* ---------- shared pieces ---------- */

function Values({ values }) {
  if (!values?.length) return null;
  return (
    <ul class="issue-values">
      {values.map((v) => (
        <li>
          <span class="issue-values-stat">{statWords(v.stat)}</span>{' '}
          <b class="num">{formatValue(v.value)} {v.unit}</b>
          <span class="subtle"> · limit {SIGN[v.qualifier] || ''} <span class="num">{formatValue(v.limit)}</span> {v.unit}{v.pct !== null ? ` · ${v.pct}% over` : ''}</span>
        </li>
      ))}
    </ul>
  );
}

/** Cause select and the one-line note, with its own Save. */
function CauseForm({ inv, causes, locked, fromReport, reload }) {
  const [cause, setCause] = useState(inv.cause || '');
  const [note, setNote] = useState(inv.note || '');
  const [state, run] = useAction();
  const id = `cause-${inv.key}`;
  const changed = cause !== (inv.cause || '') || note.trim() !== (inv.note || '');
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      if (!cause) throw new Error('Choose a cause first.');
      if (note.trim().length < 5) throw new Error('Add a short note on what happened (a few words is enough).');
      await call('set-cause', { cause, note, ...(fromReport ? { issueKey: inv.key } : {}) });
      await reload();
      return `Saved for ${inv.key}.`;
    });
  };
  if (locked) {
    return inv.cause ? <p class="issue-recorded">Cause: <b>{inv.cause}</b>. {inv.note}{inv.causeBy ? ` (${inv.causeBy})` : ''}</p> : <p class="subtle">No cause was recorded.</p>;
  }
  return (
    <form class="issue-cause-form" onSubmit={save}>
      <div class="issue-field">
        <label for={`${id}-select`}>Cause</label>
        <select id={`${id}-select`} value={cause} disabled={state.busy} onChange={(e) => setCause(e.currentTarget.value)}>
          <option value="">Choose the cause…</option>
          {causes.map((c) => <option value={c}>{c}</option>)}
        </select>
      </div>
      <div class="issue-field issue-field-wide">
        <label for={`${id}-note`}>What happened (one line)</label>
        <input id={`${id}-note`} type="text" maxLength={500} value={note} disabled={state.busy} placeholder="e.g. Clarifier upset after storm flow on the 14th"
          onInput={(e) => setNote(e.currentTarget.value)} />
      </div>
      <div class="issue-form-end">
        <button class={`btn${fromReport ? '' : ' btn-primary'}`} type="submit" disabled={state.busy || !changed}>{state.busy ? 'Saving…' : 'Save cause'}</button>
        <Outcome state={state} busyText="Saving the cause…" />
      </div>
      {inv.cause && !changed && !state.done && <p class="subtlest">Recorded{inv.causeBy ? ` by ${inv.causeBy}` : ''}{inv.causeAt ? ` on ${inv.causeAt}` : ''}.</p>}
    </form>
  );
}

/** The 24-hour report on file: three fields and Save. */
function RecordForm({ rec, today, locked, fromReport, reload }) {
  const [form, setForm] = useState({ phonedOn: rec.phonedOn || '', writtenOn: rec.writtenOn || '', reference: rec.reference || '' });
  const [state, run] = useAction();
  const id = `rec-${rec.key}`;
  const changed = form.phonedOn !== (rec.phonedOn || '') || form.writtenOn !== (rec.writtenOn || '') || form.reference.trim() !== (rec.reference || '');
  const set = (k) => (e) => setForm({ ...form, [k]: e.currentTarget.value });
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      await call('set-24h', { ...form, ...(fromReport ? { issueKey: rec.key } : {}) });
      await reload();
      return `Saved for ${rec.key}.`;
    });
  };
  if (locked) {
    return <p class="issue-recorded">Phoned <b class="num">{rec.phonedOn || 'not recorded'}</b> · written report <b class="num">{rec.writtenOn || 'not recorded'}</b> · reference <b>{rec.reference || 'not recorded'}</b></p>;
  }
  return (
    <form class="issue-record-form" onSubmit={save}>
      <div class="issue-field">
        <label for={`${id}-phoned`}>Date the permitting authority was phoned</label>
        <input id={`${id}-phoned`} type="date" max={today} value={form.phonedOn} disabled={state.busy} onInput={set('phonedOn')} />
      </div>
      <div class="issue-field">
        <label for={`${id}-written`}>Date the written report went</label>
        <input id={`${id}-written`} type="date" max={today} value={form.writtenOn} disabled={state.busy} onInput={set('writtenOn')} />
      </div>
      <div class="issue-field issue-field-wide">
        <label for={`${id}-ref`}>Reference</label>
        <input id={`${id}-ref`} type="text" maxLength={120} value={form.reference} disabled={state.busy} placeholder="Call log number, letter reference or the person you spoke to"
          onInput={set('reference')} />
      </div>
      <div class="issue-form-end">
        <button class={`btn${fromReport ? '' : ' btn-primary'}`} type="submit" disabled={state.busy || !changed}>{state.busy ? 'Saving…' : 'Save record'}</button>
        <Outcome state={state} busyText="Saving the record…" />
      </div>
    </form>
  );
}

function recordLozenge(r) {
  const complete = r.phonedOn && r.writtenOn && r.reference;
  if (complete && r.done) return { tone: 'success', text: 'On file' };
  if (complete) return { tone: 'warning', text: 'Close the item' };
  return { tone: 'danger', text: 'Incomplete' };
}

/* ---------- over the limit ---------- */

function OverPanel({ data, reload }) {
  const inv = data.investigation;
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">Over the limit · {inv.name || 'value'} · outfall <span class="num">{inv.outfall}</span></h2>
        <span class={`lozenge lozenge-${inv.cause ? 'success' : 'danger'}`}>{inv.cause ? 'Cause recorded' : 'Needs a cause'}</span>
      </div>
      <p class="subtle">{data.monthText}. The monthly report can’t be signed off until this has a cause and a note.</p>
      <Values values={inv.values} />
      <CauseForm key={`${inv.key}-${inv.cause}-${inv.note}`} inv={inv} causes={data.causes} locked={data.locked} reload={reload} />
    </div>
  );
}

/* ---------- 24-hour report on file ---------- */

function Report24hPanel({ data, reload }) {
  const r = data.report24h;
  const loz = recordLozenge(r);
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">24-hour report on file · {r.name || 'pollutant'} maximum · outfall <span class="num">{r.outfall}</span></h2>
        <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>
      </div>
      <p class="subtle">{data.monthText}. Outfall checks that the 24-hour reports for the month are on file before the monthly report is signed: fill in all three, then close this item.</p>
      <Values values={r.values} />
      <RecordForm key={`${r.key}-${r.phonedOn}-${r.writtenOn}-${r.reference}`} rec={r} today={data.today} locked={data.locked} reload={reload} />
    </div>
  );
}

/* ---------- monthly report ---------- */

function download(text, type, filename) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function ReportPanel({ data, reload }) {
  const p = data.packet;
  const [packet, runPacket] = useAction();
  const [audit, runAudit] = useAction();
  const blockers = data.blockers || [];
  const getPacket = () => runPacket(async () => {
    const r = await call('packet');
    if (!r) throw new Error('This work item has no packet.');
    download(r.html, 'text/html', r.filename);
    return `Downloaded ${r.filename}.`;
  });
  const getAudit = () => runAudit(async () => {
    const r = await call('audit');
    if (!r) throw new Error('No audit trail for this permit yet.');
    download(r.json, 'application/json', r.filename);
    return `Downloaded ${r.filename}.`;
  });
  return (
    <div class="issue">
      <h2 class="h-medium">Monthly report · {data.monthText}</h2>
      {p ? (
        <Message tone="success" title={`Signed off by ${p.signedBy} on ${String(p.signedAt).slice(0, 10)}`}>
          {p.page?.url ? <p>Certification packet in Confluence: <a href={p.page.url} target="_blank" rel="noreferrer">open the page</a>.</p> : <p>Download the certification packet below.</p>}
        </Message>
      ) : data.ready ? (
        <Message tone="success" title="Ready to sign off">
          <p>Every value over a limit has a cause, and every 24-hour report for the month is on file and closed. Move this item to Done to sign off.</p>
        </Message>
      ) : (
        <Message tone="warning" title={`${blockers.length} ${blockers.length === 1 ? 'thing blocks' : 'things block'} sign-off`}>
          <ul class="issue-blockers">{blockers.map((b) => <li>{b.replace(/ \(40 CFR 122\.41\(l\)\(6\)\)$/, '')}</li>)}</ul>
        </Message>
      )}

      <section class="issue-month-part" aria-labelledby="over-head">
        <h3 class="h-small" id="over-head">Values over a limit ({data.investigations.length})</h3>
        {data.investigations.length ? data.investigations.map((inv) => (
          <article class="issue-month-item">
            <div class="issue-month-item-head">
              <p><b>{inv.name || inv.summary}</b> · outfall <span class="num">{inv.outfall}</span> · <span class="subtle">{inv.key}</span></p>
              <span class={`lozenge lozenge-${inv.cause && inv.note ? 'success' : 'danger'}`}>{inv.cause && inv.note ? 'Cause recorded' : 'Needs a cause'}</span>
            </div>
            <Values values={inv.values} />
            <CauseForm key={`${inv.key}-${inv.cause}-${inv.note}`} inv={inv} causes={data.causes} locked={data.locked} fromReport reload={reload} />
          </article>
        )) : <p class="subtle">No value went over its limit this month.</p>}
      </section>

      <section class="issue-month-part" aria-labelledby="h24-head">
        <h3 class="h-small" id="h24-head">24-hour reports on file ({data.reports24h.length})</h3>
        <p class="subtlest">Outfall checks that the 24-hour reports for the month are on file before the monthly report is signed.</p>
        {data.reports24h.length ? data.reports24h.map((r) => {
          const loz = recordLozenge(r);
          return (
            <article class="issue-month-item">
              <div class="issue-month-item-head">
                <p><b>{r.name || r.summary}</b> maximum · outfall <span class="num">{r.outfall}</span> · <span class="subtle">{r.key}{r.done ? '' : ', open'}</span></p>
                <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>
              </div>
              <Values values={r.values} />
              <RecordForm key={`${r.key}-${r.phonedOn}-${r.writtenOn}-${r.reference}`} rec={r} today={data.today} locked={data.locked} fromReport reload={reload} />
            </article>
          );
        }) : <p class="subtle">None this month: no daily maximum on your 24-hour list broke.</p>}
      </section>

      <div class="issue-actions">
        <div>
          <button class={`btn${p ? ' btn-primary' : ''}`} disabled={packet.busy} onClick={getPacket}>{p ? 'Certification packet' : 'Draft packet'}</button>
          <Outcome state={packet} busyText="Building the packet…" />
        </div>
        <div>
          <button class="btn btn-subtle" disabled={audit.busy} onClick={getAudit}>Audit trail</button>
          <Outcome state={audit} busyText="Reading the audit trail…" />
        </div>
      </div>
    </div>
  );
}
