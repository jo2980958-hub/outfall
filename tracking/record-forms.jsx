// The pieces every Outfall work-item panel shares: an action's loading/success/error line, the
// values that broke (worst first), and the two records a person writes (a cause with its note,
// and the 24-hour report), each with a saved state.
import { useEffect, useState } from 'preact/hooks';
import { router } from '@forge/bridge';
import { call } from '../ui/api.js';
import { formatValue } from '../strip/words.js';
import { writtenLate, WRITTEN_DAYS } from '../guard/record-checks.js';
import { vsLimit, worstFirst, limitWord } from './value-words.js';

export const errorText = (e) => String((e && e.message) || e).replace(/^Error: /, '');
export const capital = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/** ECHO's statistic abbreviations in words: "wkly avg" -> "Weekly average". @param {string} stat */
export function statWords(stat) {
  const s = String(stat || '').toLowerCase()
    .replace(/\bwkly\b/, 'weekly').replace(/\bmo\b/, 'monthly').replace(/\bgeo\b/, 'geometric').replace(/\binst\b/, 'instantaneous')
    .replace(/\bavg\b/, 'average').replace(/\b(mx|max)\b/, 'maximum').replace(/\bmn\b|\bmin\b/, 'minimum').replace(/\s+/g, ' ').trim();
  return capital(s);
}

/** @returns {[{ busy: boolean, done: string, error: string }, (fn: () => Promise<string | void>) => Promise<void>]} */
// what a form just did, under its key: saving reloads the item and the form is drawn again (sometimes
// before the save returns), so the message goes to whichever form with that key is on screen
const flashes = new Map();
const listeners = new Map();
const FLASH_MS = 5000;

/** @param {string} [flashKey] */
export function useAction(flashKey) {
  const [state, setState] = useState(() => {
    const f = flashKey && flashes.get(flashKey);
    return { busy: false, done: f && Date.now() - f.at < FLASH_MS ? f.text : '', error: '' };
  });
  useEffect(() => {
    if (!flashKey) return undefined;
    const show = (text) => setState({ busy: false, done: text, error: '' });
    listeners.set(flashKey, show);
    // drawn before the save finished: pick up its message now
    const f = flashes.get(flashKey);
    if (f && Date.now() - f.at < FLASH_MS) show(f.text);
    return () => { if (listeners.get(flashKey) === show) listeners.delete(flashKey); };
  }, [flashKey]);
  const run = async (fn) => {
    setState({ busy: true, done: '', error: '' });
    try {
      const done = (await fn()) || '';
      setState({ busy: false, done, error: '' });
      if (flashKey && done) {
        flashes.set(flashKey, { text: done, at: Date.now() });
        listeners.get(flashKey)?.(done);
      }
    } catch (e) {
      setState({ busy: false, done: '', error: errorText(e) });
    }
  };
  return [state, run];
}

/** The line under a button: what happened, in words. */
export function Outcome({ state, busyText }) {
  return (
    <p class={`issue-outcome${state.error ? ' issue-outcome-error' : ''}`} role="status" aria-live="polite">
      {state.busy ? busyText : state.error || state.done}
    </p>
  );
}

/** A link to another work item, opened in Jira's own view. */
export function IssueLink({ issueKey, children }) {
  return <a class="issue-link" href={`/browse/${issueKey}`} onClick={(e) => { e.preventDefault(); router.navigate(`/browse/${issueKey}`); }}>{children}</a>;
}

/** The worst value prominent, the rest behind "N more". */
export function Values({ values, big }) {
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
export function CauseForm({ inv, causes, locked, fromReport, primary, reload, onSaved }) {
  const [editing, setEditing] = useState(!inv.cause);
  const [cause, setCause] = useState(inv.cause || '');
  const [note, setNote] = useState(inv.note || '');
  const [state, run] = useAction(`cause-${inv.key}`);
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
        {state.done && <Outcome state={state} busyText="" />}
      </div>
    );
  }
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      if (!cause) throw new Error('Choose a cause first.');
      if (note.trim().length < 5) throw new Error('Add a short note on what happened (a few words is enough).');
      const r = await call('set-cause', { cause, note, ...(fromReport ? { issueKey: inv.key } : {}) });
      await reload();
      onSaved?.();
      return `Saved for ${inv.key}.${upsetOpened(r)}`;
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

export const complete24h = (r) => Boolean(r.phonedOn && r.writtenOn && r.reference);

/** The 24-hour report: three fields. Complete: a one-line summary with Change. */
export function RecordForm({ rec, today, locked, fromReport, primary, reload, onSaved }) {
  const [editing, setEditing] = useState(!complete24h(rec));
  const [form, setForm] = useState({ phonedOn: rec.phonedOn || '', writtenOn: rec.writtenOn || '', reference: rec.reference || '' });
  const [state, run] = useAction(`24h-${rec.key}`);
  const id = `rec-${rec.key}`;
  const summary = (
    <p class="issue-recorded">Phoned <b class="num">{rec.phonedOn || 'not recorded'}</b> · written report <b class="num">{rec.writtenOn || 'not recorded'}</b> · reference <b>{rec.reference || 'not recorded'}</b>{writtenLate(rec) > 0 && <span class="subtle"> · the written report went {writtenLate(rec) + WRITTEN_DAYS} days after the call; 40 CFR 122.41(l)(6)(i) allows {WRITTEN_DAYS}</span>}</p>
  );
  if (locked) return summary;
  if (!editing) {
    return (
      <div class="issue-saved">
        {summary}
        <button type="button" class="btn btn-subtle" onClick={() => setEditing(true)}>Change<span class="visually-hidden"> the record for {rec.key}</span></button>
        {state.done && <Outcome state={state} busyText="" />}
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

/** " Opened 24-hour report X: ..." when an upset cause opened one. @param {any} r */
export function upsetOpened(r) {
  const keys = r?.opened24h || [];
  return keys.length ? ` Opened 24-hour report ${keys.join(', ')}: an upset that breaks a limit is reported within 24 hours.` : '';
}

export function causeLozenge(inv) {
  return inv.cause && inv.note ? { tone: 'success', text: 'Cause recorded' } : { tone: 'danger', text: 'Needs a cause' };
}

export function recordLozenge(r) {
  const missing = [r.phonedOn, r.writtenOn, r.reference].filter((x) => !x).length;
  if (!missing && r.done) return { tone: 'success', text: 'Done' };
  if (!missing) return { tone: 'warning', text: 'Close the item' };
  return { tone: 'danger', text: `${missing} ${missing === 1 ? 'detail' : 'details'} missing` };
}

/** "Blocks the Sep 2026 monthly report PA26239-2" */
export function ReportLink({ data }) {
  if (!data.reportKey) return null;
  return <p class="subtle">{data.locked ? 'Part of' : 'Blocks'} the {data.monthText} monthly report <IssueLink issueKey={data.reportKey}>{data.reportKey}</IssueLink>{data.locked ? ', signed off' : ''}.</p>;
}
