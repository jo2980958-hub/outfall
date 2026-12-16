// Outfall on a Jira work item: the outfall's count, a cause for a value over its limit, the
// 24-hour clock, or the monthly report's sign-off check and packet.
import { useEffect, useState } from 'preact/hooks';
import './issue-page.css';
import { call } from '../ui/api.js';
import { StaffGauge } from '../strip/staff-gauge.jsx';
import { monthsPhrase, quarterLabel, monthLabel } from '../strip/words.js';
import { monthIndex } from '../engine/calendar.js';

export function IssuePage({ context: ctx }) {
  const [data, setData] = useState(/** @type {any} */ (null));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const compact = ctx.moduleKey === 'outfall-glance';
  const load = () => call('issue-item').then(setData).catch((e) => setError(String(e.message || e)));
  useEffect(() => { load(); }, []);

  if (error) return <div class="issue"><p role="alert">{error}</p></div>;
  if (!data) return <div class="issue" aria-busy="true"><p class="issue-quiet">Reading Outfall’s record…</p></div>;
  const it = data.item;
  if (!it) return <div class="issue"><p class="issue-quiet">This work item is not one of Outfall’s. Outfall items come from tracking a permit on the Outfall page.</p></div>;
  const month = it.month ? monthLabel(monthIndex(it.month)) : '';

  if (it.kind === 'outfall') {
    const s = data.status || {};
    return (
      <div class={`issue issue-outfall${compact ? ' compact' : ''}`}>
        <div class="issue-count">
          <StaffGauge months={s.monthsToFlag ?? 99} size={compact ? 'row' : 'large'} />
          <div>
            <p class={`issue-big tone-${Math.min(s.monthsToFlag ?? 2, 2)}`}>{monthsPhrase(s.monthsToFlag ?? 99)}</p>
            <p class="issue-quiet">Outfall <span class="num">{it.outfall}</span> · as of {s.asOf}{s.driver ? <> · closest limit {s.driver}</> : null}</p>
            {s.epaLastFlag && <p class="issue-quiet">EPA’s latest code: <b>{s.epaLastFlag}</b>{s.epaQuarter ? ` (${quarterLabel(s.epaQuarter)})` : ''}</p>}
          </div>
        </div>
      </div>
    );
  }

  if (it.kind === 'over') {
    return (
      <div class={`issue${compact ? ' compact' : ''}`}>
        <p class="issue-head">Value over its limit · {month}</p>
        <label class="issue-cause">
          <span>Cause</span>
          <select value={it.cause || ''} disabled={saving} onChange={async (e) => {
            const cause = e.currentTarget.value;
            if (!cause) return;
            setSaving(true);
            try { await call('set-cause', { cause }); await load(); } catch (err) { setError(String(err.message || err)); } finally { setSaving(false); }
          }}>
            <option value="">Choose the cause…</option>
            {data.causes.map((c) => <option value={c}>{c}</option>)}
          </select>
        </label>
        <p class="issue-quiet">{it.cause ? `Recorded. The monthly report can be signed off once every value over a limit has a cause.` : 'The monthly report cannot be signed off until this has a cause.'}</p>
      </div>
    );
  }

  if (it.kind === '24h') {
    return (
      <div class={`issue${compact ? ' compact' : ''}`}>
        <p class="issue-head">24-hour report · {month}</p>
        <p>Phone the permitting authority within 24 hours of becoming aware; send the written report within 5 days (the due date on this item). Close this item when the written report has gone.</p>
        <p class="issue-quiet">40 CFR 122.41(l)(6). The monthly report’s sign-off waits for it.</p>
      </div>
    );
  }

  // monthly report
  const p = data.packet;
  const save = (text, type, filename) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const downloadAudit = async () => {
    const r = await call('audit');
    if (r) save(r.json, 'application/json', r.filename);
  };
  const download = async () => {
    const r = await call('packet');
    if (!r) return;
    const url = URL.createObjectURL(new Blob([r.html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url; a.download = r.filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <div class={`issue${compact ? ' compact' : ''}`}>
      <p class="issue-head">Monthly report · {month}</p>
      {p ? (
        <>
          <p>Signed off by {p.signedBy} on <span class="num">{String(p.signedAt).slice(0, 10)}</span>.</p>
          {p.page?.url ? <p>Certification packet in Confluence: <a href={p.page.url} target="_blank" rel="noreferrer">open the page</a>.</p> : null}
        </>
      ) : data.guard?.result ? (
        <p class="tone-ok">Ready to sign off: no open 24-hour report, every value over a limit has a cause. Move this item to Done.</p>
      ) : (
        <div class="slip" role="note">
          <p class="slip-title">Sign-off will be refused</p>
          <p>{String(data.guard?.errorMessage || '').replace(/^Outfall: sign-off refused\. /, '')}</p>
        </div>
      )}
      <div class="issue-actions">
        <button class="btn" onClick={download}>Download the certification packet</button>
        <button class="btn btn-quiet" onClick={downloadAudit}>Download the audit trail</button>
      </div>
    </div>
  );
}
