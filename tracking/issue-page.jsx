// Outfall on a Jira work item. Four kinds of item, four panels:
//   outfall  status, next month's ceiling, the closest limit's last six months
//   over     the worst value over its limit, and the cause with a one-line note
//   24h      the 24-hour report: phone date, written date, reference
//   report   the month's sign-off as a checklist, then the packet
// The glance (outfall-glance) is one line with a lozenge.
import { useEffect, useState } from 'preact/hooks';
import { router } from '@forge/bridge';
import './issue-page.css';
import { call } from '../ui/api.js';
import { Message } from '../ui/icons.jsx';
import { StripCell } from '../strip/strip-cell.jsx';
import { monthsPhrase, statusLozenge, formatValue } from '../strip/words.js';
import { NO_DATA } from '../engine/window.js';
import { outfallView } from './outfall-view.js';
import { vsLimit, worstFirst, limitWord } from './value-words.js';

const errorText = (e) => String((e && e.message) || e).replace(/^Error: /, '');
const capital = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/** ECHO's statistic abbreviations in words: "wkly avg" -> "Weekly average". @param {string} stat */
export function statWords(stat) {
  const s = String(stat || '').toLowerCase()
    .replace(/\bwkly\b/, 'weekly').replace(/\bmo\b/, 'monthly').replace(/\bgeo\b/, 'geometric').replace(/\binst\b/, 'instantaneous')
    .replace(/\bavg\b/, 'average').replace(/\b(mx|max)\b/, 'maximum').replace(/\bmn\b|\bmin\b/, 'minimum').replace(/\s+/g, ' ').trim();
  return capital(s);
}

/**
 * The Outfall page in Jira, from this module's own id:
 * "ari:cloud:ecosystem::extension/<app>/<environment>/static/<module>" -> "/jira/apps/<app>/<environment>".
 * @param {any} ctx
 */
export function outfallPagePath(ctx) {
  const m = /extension\/([^/]+)\/([^/]+)\//.exec(String(ctx?.localId || ''));
  return m ? `/jira/apps/${m[1]}/${m[2]}` : '';
}

/** @returns {[{ busy: boolean, done: string, error: string }, (fn: () => Promise<string | void>) => Promise<void>]} */
function useAction() {
  const [state, setState] = useState({ busy: false, done: '', error: '' });
  const run = async (fn) => {
    setState({ busy: true, done: '', error: '' });
    try {
      setState({ busy: false, done: (await fn()) || '', error: '' });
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

/** A link to another work item, opened in Jira's own view. */
function IssueLink({ issueKey, children }) {
  return <a class="issue-link" href={`/browse/${issueKey}`} onClick={(e) => { e.preventDefault(); router.navigate(`/browse/${issueKey}`); }}>{children}</a>;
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
  if (!data) return compact ? <div class="issue-glance" aria-busy="true"><span class="skeleton" style="height:16px;width:160px;display:block" /></div> : <Skeleton />;
  const it = data.item;
  if (!it) {
    return compact ? null : (
      <div class="issue"><p class="subtle">This work item is not one of Outfall’s. Outfall opens items when a permit is tracked from the Outfall page.</p></div>
    );
  }
  if (it.kind === 'outfall') return compact ? <OutfallGlance data={data} /> : <OutfallPanel data={data} ctx={ctx} />;
  if (compact) return null;
  if (it.kind === 'over') return <OverPanel data={data} reload={load} />;
  if (it.kind === '24h') return <Report24hPanel data={data} reload={load} />;
  return <ReportPanel data={data} reload={load} />;
}

/* ---------- outfall ---------- */

function monthsOf(data) {
  const m = data.status?.monthsToFlag;
  return typeof m === 'number' ? m : typeof data.view?.monthsToFlag === 'number' ? data.view.monthsToFlag : null;
}

function OutfallGlance({ data }) {
  const months = monthsOf(data);
  if (months === null) return null;
  const loz = statusLozenge(months);
  const v = data.view;
  return (
    <div class="issue-glance">
      <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>
      <span class="subtle">
        {v?.target ? <>{capital(v.target)} in {v.next}</> : data.permitName || `Outfall ${data.item.outfall}`}
        {' · '}outfall <span class="num">{data.item.outfall}</span>
      </span>
    </div>
  );
}

function OutfallPanel({ data, ctx }) {
  const { item, view, epa } = data;
  const [permit, setPermit] = useState(/** @type {any} */ (null));
  const [error, setError] = useState('');
  const [nav, runNav] = useAction();
  useEffect(() => { call('permit', { npdes: item.npdes }).then(setPermit).catch((e) => setError(errorText(e))); }, [item.npdes]);
  const months = monthsOf(data);
  const loz = months === null ? null : statusLozenge(months);
  const six = permit ? outfallView(permit, item.outfall) : null;
  const page = outfallPagePath(ctx);
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">Outfall <span class="num">{item.outfall}</span>{data.permitName ? <span class="subtle"> · {data.permitName}</span> : null}</h2>
        {loz && <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>}
      </div>
      {view && months !== null && months !== NO_DATA && (
        <Message tone={months === 0 ? 'danger' : months === 1 ? 'warning' : 'info'} title={monthsPhrase(months)}>
          <p>{view.sentence}</p>
        </Message>
      )}
      <dl class="issue-facts">
        {view && <><dt>Closest limit</dt><dd>{view.limitText}</dd></>}
        {data.status?.asOf && <><dt>Latest month</dt><dd>{data.status.asOf}</dd></>}
        {epa && (
          <>
            <dt>EPA’s latest quarter</dt>
            <dd>{epa.text}{epa.note ? <p class="subtlest issue-note">{epa.note}</p> : null}</dd>
          </>
        )}
      </dl>
      {six && (
        <section class="issue-six" aria-label={`${six.name}, last six months`}>
          <h3 class="h-small">{six.name}, last six months</h3>
          <div class="issue-six-cells">
            {six.row.cells.map((c) => <StripCell cell={c} limit={six.row.limit} farLine={six.row.farLine} />)}
          </div>
          <p class="subtlest">Each bar is a month’s average against that month’s own limit. Solid line: the limit. Dashed line: far over it. “EPA”: EPA counted the value as over.</p>
        </section>
      )}
      {!permit && !error && <div class="skeleton" style="height:96px" aria-hidden="true" />}
      {error && <p class="issue-outcome issue-outcome-error" role="alert">Could not load the permit: {error}</p>}
      {page && (
        <div class="issue-actions">
          <div>
            <button class="btn btn-primary" disabled={nav.busy} onClick={() => runNav(async () => { await router.navigate(page); return 'Opening Outfall…'; })}>Open in Outfall</button>
            <Outcome state={nav} busyText="Opening Outfall…" />
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- values ---------- */

/** The worst value prominent, the rest behind "N more". */
function Values({ values, big }) {
  const [all, setAll] = useState(false);
  if (!values?.length) return null;
  const sorted = worstFirst(values);
  const line = (v, strong) => (
    <>
      <b class={`num${strong ? ' issue-worst-value' : ''}`}>{formatValue(v.value)} {v.unit}</b>
      {' '}<span class="issue-values-stat">{statWords(v.stat).toLowerCase()}</span>
      <span class="subtle"> · {vsLimit(v).text} ({limitWord(v.qualifier)} <span class="num">{formatValue(v.limit)}</span> {v.unit})</span>
    </>
  );
  return (
    <div class={`issue-values${big ? ' issue-values-big' : ''}`}>
      <p>{line(sorted[0], big)}</p>
      {sorted.length > 1 && (all
        ? <ul>{sorted.slice(1).map((v) => <li>{line(v, false)}</li>)}</ul>
        : <button type="button" class="btn btn-link" onClick={() => setAll(true)}>{sorted.length - 1} more {sorted.length === 2 ? 'value' : 'values'}</button>)}
    </div>
  );
}

/* ---------- the two records ---------- */

/** Cause select and the one-line note. Saved: a one-line summary with Change. */
function CauseForm({ inv, causes, locked, fromReport, primary, reload, onSaved }) {
  const [editing, setEditing] = useState(!inv.cause);
  const [cause, setCause] = useState(inv.cause || '');
  const [note, setNote] = useState(inv.note || '');
  const [state, run] = useAction();
  const id = `cause-${inv.key}`;
  const summary = inv.cause
    ? <p class="issue-recorded"><b>{inv.cause}</b>: {inv.note}<span class="subtlest">{inv.causeBy ? ` · ${inv.causeBy}` : ''}{inv.causeAt ? `, ${inv.causeAt}` : ''}</span></p>
    : <p class="subtle">No cause was recorded.</p>;
  if (locked) return summary;
  if (!editing) {
    return (
      <div class="issue-saved">
        {summary}
        <button type="button" class="btn btn-subtle" onClick={() => setEditing(true)}>Change<span class="visually-hidden"> the cause for {inv.key}</span></button>
      </div>
    );
  }
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      if (!cause) throw new Error('Choose a cause first.');
      if (note.trim().length < 5) throw new Error('Add a short note on what happened (a few words is enough).');
      await call('set-cause', { cause, note, ...(fromReport ? { issueKey: inv.key } : {}) });
      await reload();
      onSaved?.();
      return `Saved for ${inv.key}.`;
    });
  };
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
        <input id={`${id}-note`} type="text" maxLength={500} value={note} disabled={state.busy} placeholder="e.g. Clarifier upset after storm flow"
          onInput={(e) => setNote(e.currentTarget.value)} />
      </div>
      <div class="issue-form-end">
        <button class={`btn${primary ? ' btn-primary' : ''}`} type="submit" disabled={state.busy}>{state.busy ? 'Saving…' : 'Save cause'}</button>
        {inv.cause && <button type="button" class="btn btn-subtle" onClick={() => { setCause(inv.cause); setNote(inv.note); setEditing(false); }}>Cancel</button>}
        <Outcome state={state} busyText="Saving the cause…" />
      </div>
    </form>
  );
}

const complete24h = (r) => Boolean(r.phonedOn && r.writtenOn && r.reference);

/** The 24-hour report: three fields. Complete: a one-line summary with Change. */
function RecordForm({ rec, today, locked, fromReport, primary, reload, onSaved }) {
  const [editing, setEditing] = useState(!complete24h(rec));
  const [form, setForm] = useState({ phonedOn: rec.phonedOn || '', writtenOn: rec.writtenOn || '', reference: rec.reference || '' });
  const [state, run] = useAction();
  const id = `rec-${rec.key}`;
  const summary = (
    <p class="issue-recorded">Phoned <b class="num">{rec.phonedOn || 'not recorded'}</b> · written report <b class="num">{rec.writtenOn || 'not recorded'}</b> · reference <b>{rec.reference || 'not recorded'}</b></p>
  );
  if (locked) return summary;
  if (!editing) {
    return (
      <div class="issue-saved">
        {summary}
        <button type="button" class="btn btn-subtle" onClick={() => setEditing(true)}>Change<span class="visually-hidden"> the record for {rec.key}</span></button>
      </div>
    );
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.currentTarget.value });
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      await call('set-24h', { ...form, ...(fromReport ? { issueKey: rec.key } : {}) });
      await reload();
      onSaved?.();
      return `Saved for ${rec.key}.`;
    });
  };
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
        <input id={`${id}-ref`} type="text" maxLength={120} value={form.reference} disabled={state.busy} placeholder="e.g. DEP call log 4471" onInput={set('reference')} />
      </div>
      <div class="issue-form-end">
        <button class={`btn${primary ? ' btn-primary' : ''}`} type="submit" disabled={state.busy}>{state.busy ? 'Saving…' : 'Save record'}</button>
        <Outcome state={state} busyText="Saving the record…" />
      </div>
    </form>
  );
}

function causeLozenge(inv) {
  return inv.cause && inv.note ? { tone: 'success', text: 'Cause recorded' } : { tone: 'danger', text: 'Needs a cause' };
}

function recordLozenge(r) {
  const missing = [r.phonedOn, r.writtenOn, r.reference].filter((x) => !x).length;
  if (!missing && r.done) return { tone: 'success', text: 'Done' };
  if (!missing) return { tone: 'warning', text: 'Close the item' };
  return { tone: 'danger', text: `${missing} ${missing === 1 ? 'detail' : 'details'} missing` };
}

/** "Blocks the Sep 2026 monthly report PA26239-2" */
function ReportLink({ data }) {
  if (!data.reportKey) return null;
  return <p class="subtle">{data.locked ? 'Part of' : 'Blocks'} the {data.monthText} monthly report <IssueLink issueKey={data.reportKey}>{data.reportKey}</IssueLink>{data.locked ? ', signed off' : ''}.</p>;
}

/* ---------- over the limit ---------- */

function OverPanel({ data, reload }) {
  const inv = data.investigation;
  const loz = causeLozenge(inv);
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">{inv.name || 'Value'} over the limit · outfall <span class="num">{inv.outfall}</span></h2>
        <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>
      </div>
      <ReportLink data={data} />
      <Values values={inv.values} big />
      <CauseForm key={`${inv.key}-${inv.cause}-${inv.note}`} inv={inv} causes={data.causes} locked={data.locked} primary reload={reload} />
    </div>
  );
}

/* ---------- 24-hour report ---------- */

function Report24hPanel({ data, reload }) {
  const r = data.report24h;
  const loz = recordLozenge(r);
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">24-hour report · {r.name || 'pollutant'} maximum · outfall <span class="num">{r.outfall}</span></h2>
        <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>
      </div>
      <ReportLink data={data} />
      <Values values={r.values} big />
      <p class="subtle">Record the call and the written report, then close this item. Outfall checks every 24-hour report of the month before the monthly report is signed off.</p>
      <RecordForm key={`${r.key}-${r.phonedOn}-${r.writtenOn}-${r.reference}`} rec={r} today={data.today} locked={data.locked} primary reload={reload} />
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

/** One checklist row: collapsed to a line, expands to fill in. */
function Row({ row, open, onToggle, ticked, onTick, data, reload }) {
  const over = row.kind === 'over';
  const loz = over ? causeLozenge(row) : recordLozenge(row);
  const worst = row.values?.length ? worstFirst(row.values)[0] : null;
  const line = over && row.cause ? `${row.cause}: ${row.note}`
    : !over && complete24h(row) ? `Phoned ${row.phonedOn}, written ${row.writtenOn}`
      : worst ? `${formatValue(worst.value)} ${worst.unit}, ${vsLimit(worst).text}` : '';
  const panel = `row-${row.key}`;
  return (
    <li class={`issue-row${open ? ' issue-row-open' : ''}`}>
      <div class="issue-row-head">
        {onTick && <input type="checkbox" class="issue-tick" checked={ticked} onChange={(e) => onTick(e.currentTarget.checked)} aria-label={`Tick ${row.key} to give it the same cause as others`} />}
        <button type="button" class="issue-row-toggle" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
          <span class="issue-row-name"><b>{row.name || row.summary}</b>{over ? '' : ' maximum'} · outfall <span class="num">{row.outfall}</span> <span class="subtlest">{row.key}{!over && !row.done ? ', open' : ''}</span></span>
          {line && <span class="issue-row-line subtle">{line}</span>}
        </button>
        <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>
      </div>
      {open && (
        <div class="issue-row-body" id={panel}>
          <Values values={row.values} />
          {over
            ? <CauseForm key={`${row.key}-${row.cause}-${row.note}`} inv={row} causes={data.causes} locked={data.locked} fromReport reload={reload} onSaved={onToggle} />
            : <RecordForm key={`${row.key}-${row.phonedOn}-${row.writtenOn}-${row.reference}`} rec={row} today={data.today} locked={data.locked} fromReport reload={reload} onSaved={onToggle} />}
        </div>
      )}
    </li>
  );
}

/** One cause and note for every ticked row. */
function BulkCause({ keys, causes, reload, onDone }) {
  const [cause, setCause] = useState('');
  const [note, setNote] = useState('');
  const [state, run] = useAction();
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      if (!cause) throw new Error('Choose a cause first.');
      if (note.trim().length < 5) throw new Error('Add a short note on what happened (a few words is enough).');
      const r = await call('set-causes', { keys, cause, note });
      await reload();
      onDone();
      return `Saved for ${r.saved.join(', ')}.`;
    });
  };
  return (
    <form class="issue-bulk issue-cause-form" onSubmit={save} aria-label="Same cause for the ticked items">
      <p class="issue-field-wide"><b>Same cause for {keys.length} ticked {keys.length === 1 ? 'item' : 'items'}</b></p>
      <div class="issue-field">
        <label for="bulk-cause">Cause</label>
        <select id="bulk-cause" value={cause} disabled={state.busy} onChange={(e) => setCause(e.currentTarget.value)}>
          <option value="">Choose the cause…</option>
          {causes.map((c) => <option value={c}>{c}</option>)}
        </select>
      </div>
      <div class="issue-field issue-field-wide">
        <label for="bulk-note">What happened (one line)</label>
        <input id="bulk-note" type="text" maxLength={500} value={note} disabled={state.busy} placeholder="e.g. Storm flow on the 14th" onInput={(e) => setNote(e.currentTarget.value)} />
      </div>
      <div class="issue-form-end">
        <button class="btn" type="submit" disabled={state.busy}>{state.busy ? 'Saving…' : `Save for ${keys.length} ${keys.length === 1 ? 'item' : 'items'}`}</button>
        <Outcome state={state} busyText="Saving the causes…" />
      </div>
    </form>
  );
}

function ReportPanel({ data, reload }) {
  const p = data.packet;
  const [open, setOpen] = useState(/** @type {string | null} */ (null));
  const [ticked, setTicked] = useState(/** @type {string[]} */ ([]));
  const [packet, runPacket] = useAction();
  const [audit, runAudit] = useAction();
  const blockers = data.blockers || [];
  const rows = [...data.investigations, ...data.reports24h];
  const isDone = (r) => (r.kind === 'over' ? Boolean(r.cause && r.note) : complete24h(r) && r.done);
  const done = rows.filter(isDone).length;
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
  const toggle = (key) => () => setOpen(open === key ? null : key);
  const tick = (key) => (on) => setTicked(on ? [...ticked, key] : ticked.filter((k) => k !== key));
  const row = (r) => (
    <Row row={r} data={data} reload={reload} open={open === r.key} onToggle={toggle(r.key)}
      ticked={ticked.includes(r.key)} onTick={r.kind === 'over' && !data.locked ? tick(r.key) : null} />
  );
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">Monthly report · {data.monthText}</h2>
        {rows.length > 0 && !p && <span class="subtle num">{done} of {rows.length} done</span>}
      </div>
      {rows.length > 0 && !p && (
        <div class="issue-progress" role="progressbar" aria-label="Sign-off checklist" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={done}>
          <span style={{ width: `${(done / rows.length) * 100}%` }} />
        </div>
      )}
      {p ? (
        <Message tone="success" title={`Signed off by ${p.signedBy} on ${String(p.signedAt).slice(0, 10)}`}>
          {p.page?.url ? <p>Certification packet in Confluence: <a href={p.page.url} target="_blank" rel="noreferrer">open the page</a>.</p> : <p>Download the certification packet below.</p>}
        </Message>
      ) : data.ready ? (
        <Message tone="success" title="Ready to sign off">
          <p>Every value over a limit has a cause, and every 24-hour report is complete and closed. Move this item to Done to sign off.</p>
        </Message>
      ) : (
        <Message tone="warning" title={`${blockers.length} ${blockers.length === 1 ? 'thing blocks' : 'things block'} sign-off`}>
          <ul class="issue-blockers">{blockers.map((b) => <li>{b}.</li>)}</ul>
        </Message>
      )}

      {ticked.length > 0 && <BulkCause keys={ticked} causes={data.causes} reload={reload} onDone={() => setTicked([])} />}

      <section class="issue-part" aria-labelledby="over-head">
        <h3 class="h-small" id="over-head">Values over a limit ({data.investigations.length})</h3>
        {data.investigations.length
          ? <ul class="issue-rows">{data.investigations.map(row)}</ul>
          : <p class="subtle">No value went over its limit this month.</p>}
      </section>

      <section class="issue-part" aria-labelledby="h24-head">
        <h3 class="h-small" id="h24-head">24-hour reports ({data.reports24h.length})</h3>
        {data.reports24h.length
          ? <ul class="issue-rows">{data.reports24h.map(row)}</ul>
          : <p class="subtle">None this month: no daily maximum on your 24-hour list broke.</p>}
      </section>

      <div class="issue-actions">
        <div>
          <button class="btn btn-primary" disabled={packet.busy || !(p || data.ready)} onClick={getPacket}>{p ? 'Download certification packet' : 'Download draft packet'}</button>
          {!p && !data.ready && !packet.error && <p class="subtlest">Available when nothing blocks sign-off.</p>}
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
