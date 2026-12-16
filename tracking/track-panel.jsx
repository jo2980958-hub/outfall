// The Jira side of a permit on the strip: track it (with its 24-hour list), then add the next
// month's report and see the work Outfall opened.
import { useEffect, useState } from 'preact/hooks';
import { call, context, openUrl } from '../ui/api.js';
import { pollutantName, monthLabel } from '../strip/words.js';
import { monthIndex, monthKey } from '../engine/calendar.js';
import { blankSheet, parseReport } from '../reports/report-csv.js';

const KIND_WORDS = { report: 'Monthly report to sign off', over: 'Over the limit', '24h': '24-hour report' };

/** @param {{ npdes: string, permit: any, onChanged: () => void }} props */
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
    call('tracked', { npdes }).then((t) => live && setTracked(t));
    call('next-report', { npdes }).then((n) => live && setNext(n));
    call('maximum-limits', { npdes }).then((m) => live && setMaxima(m || []));
    return () => { live = false; };
  }, [npdes]);

  const browse = (key) => openUrl(`${site}/browse/${key}`);
  const run = async (what, fn) => {
    setBusy(what); setError('');
    try { await fn(); } catch (e) { setError(String(e.message || e)); } finally { setBusy(''); }
  };

  if (tracked === undefined) return null;

  if (!tracked) {
    return (
      <section class="track" aria-labelledby="track-title">
        <h2 id="track-title">Track this permit in Jira</h2>
        <p>Outfall creates a project for <span class="num">{npdes}</span>, one work item per outfall, and puts the sign-off guard on the project’s workflow.</p>
        {maxima.length > 0 && (
          <details class="track-more">
          <summary>24-hour reporting list ({pick.length ? `${pick.length} chosen` : 'none chosen'})</summary>
          <fieldset class="track-24h">
            <legend>Tick the pollutants the permit lists for 24-hour reporting of a daily-maximum breach (from the permit’s conditions)</legend>
            {maxima.map((m) => (
              <label>
                <input type="checkbox" checked={pick.includes(m.parameter)}
                  onChange={(e) => setPick(e.currentTarget.checked ? [...pick, m.parameter] : pick.filter((p) => p !== m.parameter))} />
                <span>{pollutantName(m.name)} <small>{String(m.statDesc || '').toLowerCase()}</small></span>
              </label>
            ))}
          </fieldset>
          </details>
        )}
        <button class="btn btn-primary" disabled={Boolean(busy)} onClick={() => run('track', async () => {
          const r = await call('track', { npdes, list24h: pick });
          setTracked({ projectKey: r.projectKey, list24h: pick });
          setResult({ tracked: r });
          onChanged();
        })}>{busy === 'track' ? 'Creating the project…' : 'Track in Jira'}</button>
        {error && <p class="track-error" role="alert">{error}</p>}
      </section>
    );
  }

  return (
    <section class="track" aria-labelledby="track-title">
      <h2 id="track-title">
        Tracked in Jira as <button class="btn-link num" onClick={() => openUrl(`${site}/jira/core/projects/${tracked.projectKey}/board`)}>{tracked.projectKey}</button>
      </h2>
      {next && !result?.report && (
        <p>
          EPA’s records for this permit run one month past the snapshot: the <b>{monthLabel(monthIndex(next.month))}</b> report ({next.values} values).
          Add it as this month’s report.
        </p>
      )}
      {next && !result?.report && (
        <button class="btn btn-primary" disabled={Boolean(busy)} onClick={() => run('report', async () => {
          const r = await call('add-report', { npdes });
          setResult({ report: r });
          onChanged();
        })}>{busy === 'report' ? 'Adding the report…' : `Add the ${monthLabel(monthIndex(next.month))} report`}</button>
      )}
      <details class="track-more">
        <summary>Add a month from the lab’s results (CSV)</summary>
        <CsvReport permit={permit} busy={busy} onRows={(rows) => run('csv', async () => {
          const r = await call('add-report', { npdes, rows });
          setResult({ report: r });
          onChanged();
        })} />
      </details>
      {result?.report && (
        <div class="track-result" role="status">
          <p>
            <b>{monthLabel(monthIndex(result.report.month))}</b> added: {result.report.values} values, {result.report.over} over a limit across {result.report.investigations} {result.report.investigations === 1 ? 'pollutant' : 'pollutants'}.
            Months to EPA flag went from <b class="num">{result.report.before}</b> to <b class="num">{result.report.after}</b>.
          </p>
          <ul>
            {result.report.created.map((c) => (
              <li><button class="btn-link num" onClick={() => browse(c.key)}>{c.key}</button> {KIND_WORDS[c.kind] || c.kind}</li>
            ))}
          </ul>
        </div>
      )}
      {error && <p class="track-error" role="alert">{error}</p>}
    </section>
  );
}

/** Upload a filled sheet (or an ECHO-style export) for any month. */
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
      <p>Download the blank sheet for {monthLabel(latest + 1)}, fill in the values, and add it here. EPA’s own CSV columns work too.</p>
      <div class="track-csv-row">
        <button class="btn" onClick={sheet}>Download the blank sheet</button>
        <label class="btn">
          {busy === 'csv' ? 'Adding…' : 'Choose a CSV'}
          <input type="file" accept=".csv,text/csv" class="visually-hidden" disabled={Boolean(busy)} onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) read(f); }} />
        </label>
      </div>
      {note && <p class="track-note" role="status">{note}</p>}
    </div>
  );
}
