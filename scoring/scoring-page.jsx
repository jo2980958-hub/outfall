// "How accurate is this?": Outfall's reading against the flags EPA itself gave, on five states it
// was never tuned on. A drawer, so the main screens stay about the permits.
import { useEffect, useRef } from 'preact/hooks';
import './scoring-page.css';
import card from './scorecard.json';
import { Icon } from '../ui/icons.jsx';

const pct = (x) => `${Math.round(x * 100)}%`;
const int = (n) => n.toLocaleString('en-US');
const range = (rows, key) => {
  const sorted = [...rows].sort((a, b) => a[key] - b[key]);
  return { lo: sorted[0], hi: sorted[sorted.length - 1] };
};

const MISSED = [
  ['epa_flagged_prev_q', 'EPA kept a flag on from the quarter before', 'EPA’s code stays on until the plant is back in compliance; Outfall reads each quarter from its own months.'],
  ['other_limit_breach_only', 'Only daily-maximum limits broke', 'EPA can flag those (code X). Outfall’s count reads monthly averages, as the regulation’s six-month criteria do.'],
  ['we_flagged_prev_q', 'Outfall’s count closed a quarter earlier', 'The same breaches, read one quarter apart.'],
  ['monthly_breach_below_rule', 'Fewer breaches than the count needs', 'EPA flagged with fewer bad months than the published criteria: a judgment call.'],
  ['no_breach_reported', 'No value over any limit that quarter', 'Nothing in the reports explains EPA’s code.'],
];

/** The numbers the drawer states, computed from the scorecard. Exported for tests. */
export function accuracyFacts(c = card) {
  const p = c.pooled;
  const withoutMo = c.held.filter((r) => r.state !== 'MO');
  const warnedNoMo = withoutMo.reduce((n, r) => n + r.warned, 0) / withoutMo.reduce((n, r) => n + r.newFlags, 0);
  const extraTotal = Object.values(c.extra).reduce((a, b) => a + b, 0);
  return {
    p, recall: range(c.held, 'recall'), precision: range(c.held, 'precision'), warned: range(c.held, 'shareWarned'),
    warnedNoMo, extraTotal, extraNext: c.extra.epa_flags_next_q || 0,
  };
}

/** @param {{ onClose: () => void }} props */
export function AccuracyDrawer({ onClose }) {
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.focus();
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); if (prev && prev.focus) prev.focus(); };
  }, []);
  const f = accuracyFacts();
  const p = f.p;
  const maxDist = Math.max(...p.leadDist.map((d) => d[1]));
  const missedTotal = Object.values(card.missed).reduce((a, b) => a + b, 0);
  return (
    <div class="drawer-scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="acc-title" tabIndex={-1} ref={ref}>
        <header class="drawer-head">
          <h2 id="acc-title" class="h-large">How accurate is this?</h2>
          <button class="btn btn-subtle" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </header>
        <div class="drawer-body">
          <p>We checked Outfall against the flags EPA itself gave, on five states it was never tuned on: Missouri, Michigan, California, Illinois and Colorado, fiscal years 2023 to 2026. The test was written down before any of their data was read, then run once.</p>

          <ul class="acc-facts">
            <li><b class="num">{pct(p.recall)}</b> of the quarters EPA flagged, Outfall flagged too. By state: {pct(f.recall.lo.recall)} in {f.recall.lo.name} to {pct(f.recall.hi.recall)} in {f.recall.hi.name}.</li>
            <li><b class="num">{pct(p.precision)}</b> of the quarters Outfall flagged, EPA flagged too. By state: {pct(f.precision.lo.precision)} to {pct(f.precision.hi.precision)}.</li>
            <li>Before <b class="num">{pct(p.shareWarned)}</b> of EPA’s new flags ({int(p.warned)} of {int(p.newFlags)}), Outfall already showed one bad month or less to go. By state: {pct(f.warned.lo.shareWarned)} in {f.warned.lo.name} to {pct(f.warned.hi.shareWarned)} in {f.warned.hi.name}; {pct(f.warnedNoMo)} without Missouri, which has half the new flags.</li>
            <li>A warning is not a verdict. About one warning in three (<span class="num">{pct(p.warningPrecision)}</span>) was followed by an EPA flag the next quarter. Of the {int(f.extraTotal)} quarters Outfall flagged and EPA didn’t, EPA flagged {int(f.extraNext)} the quarter after.</li>
          </ul>

          <figure class="acc-lead">
            <figcaption class="h-small">How long the warning had been showing before EPA’s new flag</figcaption>
            <div class="lead-bars">
              {p.leadDist.map(([m, n]) => (
                <div class="lead-row">
                  <span class="lead-label">{m === 6 ? '6+ months' : m === 1 ? '1 month' : `${m} months`}</span>
                  <span class="lead-track"><span class="lead-bar" style={{ width: `${(n / maxDist) * 100}%` }} /></span>
                  <span class="lead-n num">{int(n)}</span>
                </div>
              ))}
            </div>
            <p class="subtlest">The lookback stops at six months. No warning before {int(p.newFlags - p.warned)} of the new flags.</p>
          </figure>

          <div class="score-wrap" tabIndex={0} role="region" aria-label="Every state, scored the same way">
            <table class="score-table">
              <caption class="h-small">Every state, scored the same way</caption>
              <thead>
                <tr>
                  <th scope="col">State</th>
                  <th scope="col" class="r">Quarters</th>
                  <th scope="col" class="r"><abbr title="Cohen's kappa: agreement beyond chance, 0 to 1">Agreement</abbr></th>
                  <th scope="col" class="r">EPA agreed</th>
                  <th scope="col" class="r">Caught EPA’s</th>
                  <th scope="col" class="r">Warned first</th>
                </tr>
              </thead>
              <tbody>
                {card.held.map((r) => <Row r={r} />)}
                <Row r={{ ...p, name: 'Five states together' }} strong />
                <tr class="sep"><th colspan={6} scope="rowgroup" class="subtlest">States the engine was built on</th></tr>
                {card.dev.map((r) => <Row r={r} />)}
              </tbody>
            </table>
          </div>
          <p class="subtlest">Agreement is Cohen’s kappa: 0 is chance, 1 is perfect. Plain “% agree” isn’t used because EPA flags so few quarters that guessing “never” would already agree on most of them.</p>

          <section>
            <h3 class="h-medium">Why they differ</h3>
            <p class="subtle">EPA flagged {int(missedTotal)} quarters Outfall didn’t. Each is filed under the first reason that fits, in an order fixed before the run:</p>
            <ul class="why">
              {MISSED.map(([k, title, why]) => <li><span class="num why-n">{int(card.missed[k] || 0)}</span><span><b>{title}.</b> {why}</span></li>)}
            </ul>
          </section>

          <p class="subtlest">Rebuild any state’s numbers from EPA’s public files: <code>{card.command}</code>. The protocol and file hashes are in the repository under eval/.</p>
        </div>
      </aside>
    </div>
  );
}

function Row({ r, strong }) {
  return (
    <tr class={strong ? 'strong' : ''}>
      <th scope="row">{r.name}</th>
      <td class="r num">{int(r.n)}</td>
      <td class="r num">{r.kappa.toFixed(2)}</td>
      <td class="r num">{pct(r.precision)}</td>
      <td class="r num">{pct(r.recall)}</td>
      <td class="r num">{pct(r.shareWarned)}</td>
    </tr>
  );
}
