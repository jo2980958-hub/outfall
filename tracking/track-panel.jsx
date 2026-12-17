// The Jira side of a permit: track it, then add each month's report and see the work Outfall opened.
import { useEffect, useState } from 'preact/hooks';
import './track-panel.css';
import { call, context, openUrl } from '../ui/api.js';
import { Message } from '../ui/icons.jsx';
import { pollutantName, monthLabel, monthsPhrase } from '../strip/words.js';
import { monthIndex, monthKey } from '../engine/calendar.js';
import { blankSheet, parseReport } from '../reports/report-csv.js';

const KIND_WORDS = { report: 'Monthly report to sign off', over: 'Investigation: value over its limit', '24h': '24-hour report on file' };

/**
 * Pollutants whose daily or instantaneous maximum broke in the next report: the ones a permit
 * that lists them for 24-hour reporting would have phoned in. Shown as a suggestion with its reason.
 * @param {any[]} maxima
 * @param {any} next
 */
function suggested(maxima, next) {
  return next && next.maximaOver ? maxima.filter((m) => next.maximaOver.includes(m.parameter)).map((m) => m.parameter) : [];
}

/** @param {{ npdes: string, permit: any, onChanged: () => void }} props */

/** Before and after a month is added, in words: "1 bad month away, now at EPA’s count". */
function countChange(before, after) {
  const b = monthsPhrase(before), a = monthsPhrase(after);
  return b === a ? `still ${a.charAt(0).toLowerCase()}${a.slice(1)}` : `${b}, now ${a.charAt(0).toLowerCase()}${a.slice(1)}`;
}
export function TrackPanel({ npdes, permit, onChanged }) {
  const [tracked, setTracked] = useState(/** @type {any} */ (undefined));
  const [next, setNext] = useState(/** @type {any} */ (null));
  const [maxima, setMaxima] = useState(/** @type {any[]} */ ([]));
  const [pick, setPick] = useState(/** @type {string[]} */ ([]));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(/** @type {any} */ (null));
  const [site, setSite] = useState('');

  useEffect(() => {
    let live = true;
    setTracked(undefined); setResult(null); setError(''); setPick([]);
    context().then((c) => live && setSite(c.siteUrl || ''));
    Promise.all([call('tracked', { npdes }), call('next-report', { npdes }), call('maximum-limits', { npdes })])
      .then(async ([t, n, m]) => {
        // the project was deleted in Jira: the permit is back to EPA's records, so read it and its next report again
        if (t && t.gone) {
          [n, m] = await Promise.all([call('next-report', { npdes }), call('maximum-limits', { npdes })]);
          t = null;
          if (live) onChanged();
        }
        if (!live) return;
        setTracked(t); setNext(n); setMaxima(m || []);
        setPick(suggested(m || [], n));
      })
      .catch((e) => live && (setTracked(null), setError(String(e.message || e))));
    return () => { live = false; };
  }, [npdes]);

  const browse = (key) => openUrl(`${site}/browse/${key}`);
  const run = async (what, fn) => {
    setBusy(what); setError('');
    try { await fn(); } catch (e) { setError(String(e.message || e)); } finally { setBusy(''); }
  };

  if (tracked === undefined) return <div class="skeleton" style={{ height: '72px' }} aria-hidden="true" />;

  if (!tracked || !tracked.projectKey) {
    const why = suggested(maxima, next);
    return (
      <section class="track" aria-labelledby="track-title">
        <div class="track-text">
          <h2 id="track-title" class="h-small">Track this permit in Jira</h2>
          <p class="subtle">Each month’s report opens an investigation for every pollutant over its limit, and the sign-off waits until each has a cause.</p>
        </div>
        <div class="track-actions">
          <button class="btn btn-primary" disabled={Boolean(busy)} onClick={() => run('track', async () => {
            const r = await call('track', { npdes, list24h: pick });
            setTracked({ projectKey: r.projectKey, list24h: pick });
            onChanged();
          })}>{busy === 'track' ? 'Creating the project…' : 'Track in Jira'}</button>
        </div>
        {maxima.length > 0 && (
          <details class="track-more">
            <summary>24-hour reporting list ({pick.length ? `${pick.length} chosen` : 'none chosen'})</summary>
            <p class="subtle">Tick the pollutants your permit lists for 24-hour reporting. When a month’s report shows one of them broke its daily maximum, Outfall asks for the 24-hour report to be on file before the month is signed off.</p>
            {why.length > 0 && <p class="subtlest">Suggested: {why.map((c) => pollutantName(maxima.find((m) => m.parameter === c)?.name)).join(', ')}, because its daily maximum broke in {monthLabel(monthIndex(next.month))}.</p>}
            <fieldset class="track-24h">
              <legend class="visually-hidden">Pollutants listed for 24-hour reporting</legend>
              {maxima.map((m) => (
                <label>
                  <input type="checkbox" checked={pick.includes(m.parameter)}
                    onChange={(e) => setPick(e.currentTarget.checked ? [...pick, m.parameter] : pick.filter((x) => x !== m.parameter))} />
                  <span>{pollutantName(m.name)} <span class="subtlest">{String(m.statDesc || '').toLowerCase().replace('mx', 'max')}</span></span>
                </label>
              ))}
            </fieldset>
          </details>
        )}
        {error && <div class="track-wide"><Message tone="danger" title="Couldn't track this permit">{error}</Message></div>}
      </section>
    );
  }

  return (
    <section class="track" aria-labelledby="track-title">
      <div class="track-text">
        <h2 id="track-title" class="h-small">In Jira as <button class="btn-link num" onClick={() => openUrl(`${site}/jira/core/projects/${tracked.projectKey}/board`)}>{tracked.projectKey}</button></h2>
        {next && !next.added && !result?.report && <p class="subtle">The {monthLabel(monthIndex(next.month))} report is ready to add: {next.values} values from EPA’s records.</p>}
        {next?.added && !result?.report && <p class="subtle">The {monthLabel(monthIndex(next.month))} report is added: <button class="btn-link num" onClick={() => browse(next.added)}>{next.added}</button>. Its Outfall panel takes every cause on one screen.</p>}
      </div>
      {next && !next.added && !result?.report && (
        <div class="track-actions">
          <button class="btn btn-primary" disabled={Boolean(busy)} onClick={() => run('report', async () => {
            const r = await call('add-report', { npdes });
            setResult({ report: r });
            onChanged();
          })}>{busy === 'report' ? 'Adding the report…' : `Add the ${monthLabel(monthIndex(next.month))} report`}</button>
        </div>
      )}
      {result?.report && (
        <div class="track-wide">
          <Message tone="success" title={`${monthLabel(monthIndex(result.report.month))} added: ${countChange(result.report.before, result.report.after)}`}>
            <p>{result.report.values} values, {result.report.over} over a limit across {result.report.investigations} {result.report.investigations === 1 ? 'pollutant' : 'pollutants'}. Outfall opened:</p>
            <ul class="track-created">
              {result.report.created.map((c) => (
                <li><button class="btn-link num" onClick={() => browse(c.key)}>{c.key}</button> {KIND_WORDS[c.kind] || c.kind}</li>
              ))}
            </ul>
            <p class="subtlest">Open the monthly report work item: its Outfall panel takes every cause on one screen.</p>
          </Message>
        </div>
      )}
      <details class="track-more track-wide">
        <summary>Add a month from the lab’s results (CSV)</summary>
        <CsvReport permit={permit} busy={busy} onRows={(rows) => run('csv', async () => {
          const r = await call('add-report', { npdes, rows });
          setResult({ report: r });
          onChanged();
        })} />
      </details>
      {error && <div class="track-wide"><Message tone="danger" title="That didn't work">{error}</Message></div>}
    </section>
  );
}

/** Upload a filled sheet (or an EPA-style export) for any month. */
function CsvReport({ permit, busy, onRows }) {
  const [note, setNote] = useState('');
  const latest = permit ? permit.values.reduce((m, v) => Math.max(m, monthIndex(v[1])), 0) : 0;
  const nextMonth = latest ? monthKey(latest + 1) : '';
  const sheet = () => {
    const url = URL.createObjectURL(new Blob([blankSheet(permit, nextMonth)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${permit.npdes}-${nextMonth}-sheet.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const read = async (file) => {
    const parsed = parseReport(await file.text(), permit);
    if (!parsed.rows.length) { setNote(parsed.skipped.map((s) => `Line ${s.line}: ${s.reason}`).join(' · ') || 'No values in the file.'); return; }
    setNote(`${parsed.rows.length} values for ${monthLabel(monthIndex(parsed.month))}${parsed.skipped.length ? `; ${parsed.skipped.length} lines skipped (${parsed.skipped.slice(0, 2).map((s) => `line ${s.line}: ${s.reason}`).join('; ')})` : ''}.`);
    onRows(parsed.rows);
  };
  if (!permit) return null;
  return (
    <div class="track-csv">
      <p class="subtle">Download the blank sheet for {monthLabel(latest + 1)}, fill in the values, and add it here. EPA’s own CSV columns work too.</p>
      <div class="track-csv-row">
        <button class="btn" onClick={sheet}>Download the blank sheet</button>
        <label class="btn">
          {busy === 'csv' ? 'Adding…' : 'Choose a CSV'}
          <input type="file" accept=".csv,text/csv" class="visually-hidden" disabled={Boolean(busy)} onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) read(f); }} />
        </label>
      </div>
      {note && <p class="subtlest" role="status">{note}</p>}
    </div>
  );
}
