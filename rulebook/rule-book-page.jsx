// Outfall settings (Jira settings → Apps): where EPA's records stand, the one action (reload them),
// and the rules Outfall applies in plain words. Citations and hashes sit behind "Verification details".
import { useEffect, useState } from 'preact/hooks';
import './rule-book-page.css';
import { call } from '../ui/api.js';
import { Message } from '../ui/icons.jsx';
import { monthLabel } from '../strip/words.js';
import { monthIndex } from '../engine/calendar.js';

const PLAIN = {
  'far-over': 'Two months far over a limit in six',
  chronic: 'Four months over a limit in six',
  'late-report': 'A monthly report more than 30 days late',
  schedule: 'A compliance date missed by 90 days',
  'public-reports': 'EPA publishes the results',
  '24-hour': 'Report within 24 hours, in writing within 5 days',
  '24-hour-list': 'What needs a 24-hour report',
  certification: 'The signatory’s statement',
};
const USED = new Set(['far-over', 'chronic', '24-hour', '24-hour-list', 'certification']);

export function RuleBookPage() {
  const [data, setData] = useState(/** @type {any} */ (null));
  const [error, setError] = useState('');
  const [reload, setReload] = useState(/** @type {{ busy?: boolean, text?: string, tone?: string }} */ ({}));
  const load = () => (call('settings').catch(() => call('rule-book'))).then(setData).catch((e) => setError(String(e.message || e)));
  useEffect(() => { load(); }, []);

  if (error) return <div class="rb"><Message tone="danger" title="Settings could not load">{error} Reload the page to try again.</Message></div>;
  if (!data) {
    return (
      <div class="rb" aria-busy="true">
        <h1>Outfall settings</h1>
        <div class="skeleton" style={{ height: '120px' }} />
        <div class="skeleton" style={{ height: '320px' }} />
      </div>
    );
  }
  const s = data.snapshot;
  const p = data.progress;
  const loaded = !p || p.state === 'loaded';
  const rules = data.books.flatMap((b) => b.rules.map((r) => ({ ...r, book: b })));
  const doReload = async () => {
    setReload({ busy: true });
    try {
      const r = await call('reload-seed');
      setReload({ text: `Reloading EPA’s records: ${r.done} of ${r.total} parts so far. Permits and history refresh as they load.`, tone: 'info' });
      setTimeout(load, 3000);
    } catch (e) {
      setReload({ text: String(e.message || e), tone: 'danger' });
    }
  };

  return (
    <div class="rb">
      <h1>Outfall settings</h1>

      <section class="rb-card rb-data" aria-labelledby="data-title">
        <div>
          <h2 id="data-title" class="h-medium">EPA records</h2>
          <p class="rb-big">{loaded ? <>Monthly reports through <b>{monthLabel(monthIndex(s.through))}</b> for {s.permits} permits in Ohio and Pennsylvania.</> : <>Loading: {p.done} of {p.total} parts.</>}</p>
          <p class="subtle">{s.values.toLocaleString('en-US')} monthly results against {s.limits.toLocaleString('en-US')} permit limits, from EPA’s public ECHO files.{data.loadedMs ? ` Loaded on this site ${new Date(data.loadedMs).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}.` : ''} Outfall makes no calls outside Atlassian.</p>
        </div>
        <div class="rb-action">
          <button class="btn btn-primary" disabled={reload.busy} onClick={doReload}>{reload.busy ? 'Starting…' : 'Reload EPA records'}</button>
          <p class="subtlest">Only Jira administrators can reload. Tracked permits and their work items are kept.</p>
        </div>
        {reload.text && <div class="rb-wide"><Message tone={reload.tone === 'danger' ? 'danger' : 'info'}>{reload.text}</Message></div>}
      </section>

      {data.spaces && <PacketSpace spaces={data.spaces} current={data.packetSpace} />}

      <section class="rb-card" aria-labelledby="rules-title">
        <h2 id="rules-title" class="h-medium">The rules Outfall applies</h2>
        <ul class="rb-rules">
          {rules.filter((r) => USED.has(r.id)).map((r) => (
            <li class="rb-rule">
              <h3 class="h-small">{PLAIN[r.id] || r.title}</h3>
              <p>{r.plain}</p>
              <p class="subtlest">{r.citation}</p>
            </li>
          ))}
        </ul>
      </section>

      <details class="rb-card rb-verify">
        <summary class="h-small">Verification details</summary>
        <p class="subtle">The regulation’s text as stored in the app, each with the SHA-256 the build checks. Text as of {data.books[0].version}, from the eCFR.</p>
        {rules.map((r) => (
          <div class="rb-quote">
            <p class="h-small">{r.citation}</p>
            <blockquote><p>{r.quote}</p></blockquote>
            <p class="rb-hash">{r.book.id} · {r.id} · sha256 {r.quoteSha256}</p>
          </div>
        ))}
        <p class="subtle">Data: {s.source}. Snapshot sha256 {s.sha256}. Which permits: Ohio and Pennsylvania major permits with at least one month over a monthly-average limit since October 2022, in a fixed order, plus the worked examples.</p>
      </details>
    </div>
  );
}

/** Where certification packets go in Confluence. Only shown when Outfall is installed in Confluence. */
function PacketSpace({ spaces, current }) {
  const [key, setKey] = useState(current || '');
  const [state, setState] = useState(/** @type {{ busy?: boolean, text?: string, tone?: string }} */ ({}));
  const save = async () => {
    setState({ busy: true });
    try {
      await call('set-packet-space', { key });
      setState({ text: 'Saved. The next sign-off writes its packet there.', tone: 'success' });
    } catch (e) {
      setState({ text: String(e.message || e), tone: 'danger' });
    }
  };
  return (
    <section class="rb-card rb-data" aria-labelledby="space-title">
      <div>
        <h2 id="space-title" class="h-medium">Certification packets</h2>
        <p class="subtle">On sign-off Outfall writes one Confluence page per monthly report. Signing off again updates that page.</p>
        <label class="field">
          <span class="subtlest">Confluence space</span>
          <select value={key} onChange={(e) => setKey(e.currentTarget.value)}>
            {spaces.map((s) => <option value={s.key}>{s.name} ({s.key})</option>)}
          </select>
        </label>
      </div>
      <div class="rb-action">
        <button class="btn btn-primary" disabled={state.busy || !key || key === current} onClick={save}>{state.busy ? 'Saving…' : 'Use this space'}</button>
        <p class="subtlest">Only Jira administrators can change it.</p>
      </div>
      {state.text && <div class="rb-wide"><Message tone={state.tone === 'danger' ? 'danger' : 'info'}>{state.text}</Message></div>}
    </section>
  );
}
