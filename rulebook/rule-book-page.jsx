// Admin page: the rules Outfall applies, each with its CFR text and hash, and where the data
// comes from. The only screen where EPA's own terms are headings.
import { useEffect, useState } from 'preact/hooks';
import './rule-book-page.css';
import { call } from '../ui/api.js';

export function RuleBookPage() {
  const [data, setData] = useState(/** @type {any} */ (null));
  const [reload, setReload] = useState('');
  useEffect(() => { call('rule-book').then(setData); }, []);
  if (!data) return <div class="rb" aria-busy="true"><p>Loading the rule book…</p></div>;
  const s = data.snapshot;
  return (
    <div class="rb">
      <h1>Outfall rule book</h1>
      <p class="rb-lede">Every number Outfall shows comes from these rules applied to EPA’s own monthly records. The quotes are the regulation’s text; each carries the SHA-256 the build checks.</p>
      {data.books.map((b) => (
        <section class="rb-book">
          <h2>{b.id} <small>version {b.version}{b.effective ? ` · in force since ${b.effective}` : ''}</small></h2>
          {b.rules.map((r) => (
            <article class="rb-rule">
              <h3>{r.title}</h3>
              <p class="rb-plain">{r.plain}</p>
              <blockquote><p>{r.quote}</p><footer>{r.citation}</footer></blockquote>
              <p class="rb-hash num">sha256 {r.quoteSha256}</p>
            </article>
          ))}
          <p class="rb-source">{b.source}</p>
        </section>
      ))}
      <section class="rb-book">
        <h2>Terms</h2>
        <dl class="rb-terms">
          <dt>SNC</dt><dd>Significant noncompliance. On screen: “EPA’s flag”. Quarterly codes E and X.</dd>
          <dt>TRC</dt><dd>Technical review criteria: 1.4 × the limit (Group I pollutants), 1.2 × (Group II). On screen: “far over the limit”.</dd>
          <dt>DMR</dt><dd>Discharge monitoring report. On screen: “monthly report”.</dd>
          <dt>QNCR / HLRNC</dt><dd>EPA’s quarterly noncompliance report and its code per permit-quarter.</dd>
          <dt>E90</dt><dd>EPA’s violation code on a single value over its effluent limit. On screen: EPA’s key under each value.</dd>
          <dt>NODI</dt><dd>No-data indicator on a value (for example B, not detected).</dd>
        </dl>
      </section>
      <section class="rb-book">
        <h2>Data</h2>
        <p>
          {s.permits} permits ({s.limits.toLocaleString('en-US')} limits, {s.values.toLocaleString('en-US')} monthly values) through {s.through}, fiscal years {s.fiscalYears.join(', ')}.
          Source: {s.source}. Snapshot SHA-256 <span class="num">{s.sha256}</span>.
        </p>
        <p>Which permits: Ohio and Pennsylvania permits with at least one month over a monthly-average limit since October 2022; majors first, then in SHA-1 order of the permit id, 150 per state, plus the casebook permits. Outfall makes no calls outside Atlassian.</p>
        <button class="btn" disabled={Boolean(reload)} onClick={async () => { setReload('Reloading…'); const p = await call('reload-seed'); setReload(`Reloading EPA records: ${p.done} of ${p.total}. The Outfall page shows progress.`); }}>
          Reload EPA records
        </button>
        {reload && <p role="status">{reload}</p>}
      </section>
    </div>
  );
}
