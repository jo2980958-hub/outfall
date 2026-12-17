// The monthly report's panel: the month's sign-off as a checklist. One row per value over a
// limit and per 24-hour report, collapsed to a line, expanding to fill in; tick several rows to
// give them one cause; the packet download is the one primary button.
import { useState } from 'preact/hooks';
import { call } from '../ui/api.js';
import { Message } from '../ui/icons.jsx';
import { formatValue, pollutantName } from '../strip/words.js';
import { vsLimit, worstFirst } from './value-words.js';
import { useAction, Outcome, Values, CauseForm, RecordForm, causeLozenge, recordLozenge, complete24h, statWords, upsetOpened } from './record-forms.jsx';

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
      : worst ? `${formatValue(worst.value)} ${worst.unit} ${statWords(worst.stat).toLowerCase()}, ${vsLimit(worst).text}`.replace(/ ,/, ',') : '';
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
      // this box closes once nothing is ticked, so the panel keeps the message
      onDone(`Saved for ${r.saved.join(', ')}.${upsetOpened(r)}`);
      return '';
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

export function ReportPanel({ data, reload }) {
  const p = data.packet;
  const [open, setOpen] = useState(/** @type {string | null} */ (null));
  const [ticked, setTicked] = useState(/** @type {string[]} */ ([]));
  const [bulkDone, setBulkDone] = useState("");
  const [packet, runPacket] = useAction();
  const [audit, runAudit] = useAction();
  // the panel names pollutants, not issue keys; Jira's own refusal message keeps the keys
  const labels = new Map([...(data.investigations || []), ...(data.reports24h || [])].map((i) => [i.key, `${pollutantName(i.name) || 'a value'} at outfall ${i.outfall}`]));
  const blockers = (data.blockers || []).map((b) => b.replace(/\b[A-Z][A-Z0-9]+-\d+\b/g, (k) => labels.get(k) || k));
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
        {rows.length > 0 && !p && <span class="subtle num">{done} of {rows.length} ready</span>}
      </div>
      {rows.length > 0 && !p && (
        <div class="issue-progress" role="progressbar" aria-label="Sign-off checklist" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={done}>
          <span style={{ width: `${(done / rows.length) * 100}%` }} />
        </div>
      )}
      {p && !data.locked && (
        <p class="subtle">Reopened: signed off earlier by {p.signedBy} on {String(p.signedAt).slice(0, 10)}. Correct the record, then move it to Done to sign it off again.</p>
      )}
      {p && data.locked ? (
        <Message tone="success" title={`Signed off by ${p.signedBy} on ${String(p.signedAt).slice(0, 10)}`}>
          {p.page?.url ? <p>Certification packet in Confluence: <a href={p.page.url} target="_blank" rel="noreferrer">open the page</a>.</p> : <p>Download the certification packet below.</p>}
        </Message>
      ) : data.ready ? (
        <Message tone="success" title="Ready to sign off">
          <p>Every value over a limit has a cause, and every 24-hour report is complete and closed. Move this item to Done to sign off.</p>
        </Message>
      ) : (
        <Message tone="warning" title={rows.length - done > 0
          ? `${rows.length - done} of ${rows.length} items ${rows.length - done === 1 ? 'still blocks' : 'still block'} sign-off`
          : 'Sign-off is blocked'}>
          <ul class="issue-blockers">{blockers.map((b) => <li>{b}.</li>)}</ul>
        </Message>
      )}

      {ticked.length > 0 && <BulkCause keys={ticked} causes={data.causes} reload={reload} onDone={(text) => { setTicked([]); setBulkDone(text); }} />}
      {bulkDone && ticked.length === 0 && <p class="issue-outcome" role="status" aria-live="polite">{bulkDone}</p>}

      <section class="issue-part" aria-labelledby="over-head">
        <h3 class="h-small" id="over-head">Values over a limit ({data.investigations.length})</h3>
        {!data.locked && data.investigations.some((i) => !i.cause) && <p class="subtlest">Open an item to give it a cause{data.investigations.filter((i) => !i.cause).length > 1 ? ', or tick several to give them one' : ''}.</p>}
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
          <button class={`btn ${p || data.ready ? 'btn-primary' : 'btn-subtle'}`} disabled={packet.busy || !(p || data.ready)} onClick={getPacket}>{p ? 'Download certification packet' : 'Download draft packet'}</button>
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
