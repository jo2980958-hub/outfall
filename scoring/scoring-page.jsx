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

/** @param {{ onClose: () => void, onExamples?: () => void }} props */
export function AccuracyDrawer({ onClose, onExamples }) {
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
          <section class="acc-answer">
            <p class="h-medium">Outfall warned ahead of {Math.round(p.shareWarned * 10)} in 10 new EPA flags, usually by a month.</p>
            <p>About 1 warning in 3 is followed by a flag the next quarter; the rest pass without one, because a warning means one bad month is still left. When EPA does flag a quarter, Outfall had flagged it too {pct(p.recall)} of the time.</p>
            <p class="subtlest">Checked against EPA’s own quarterly flags for 32,334 permit-quarters in five states Outfall was never tuned on (Missouri, Michigan, California, Illinois, Colorado), fiscal 2023–2026.</p>
          </section>

          <section class="acc-facts-2">
            <h3 class="h-small">Next month’s ceiling</h3>
            <p>In the same five states a limit was one bad month away and the next month was reported {int(card.ceiling.nextReported)} times. The plant stayed under Outfall’s ceiling {pct(card.ceiling.heldInside / card.ceiling.nextReported)} of the time and the count stayed open; every time it went past, the count completed. No exceptions in {int(card.ceiling.allNext)} cases across seven states.</p>
            <h3 class="h-small">Why it matters</h3>
            <p>In fiscal 2026 EPA flagged {int(card.impact.flaggedFy2026)} permits nationwide for effluent violations, about {int(card.impact.perQuarter)} each quarter. Within a year, {pct(card.impact.followedShare)} of newly flagged permits faced formal enforcement (median penalty ${int(card.impact.medianPenalty)} where one was set). Source: EPA ECHO quarterly noncompliance history and formal enforcement files.</p>
          </section>

          <section>
            <h3 class="h-small">By state</h3>
            <div class="score-wrap" tabIndex={0} role="region" aria-label="Results by state">
              <table class="score-table">
                <thead>
                  <tr>
                    <th scope="col">State</th>
                    <th scope="col" class="r">Warned a month or more early</th>
                    <th scope="col" class="r">Of EPA’s flags, Outfall caught</th>
                    <th scope="col" class="r">Of Outfall’s flags, EPA agreed</th>
                  </tr>
                </thead>
                <tbody>
                  {card.held.map((r) => <Row r={r} />)}
                  <Row r={{ ...p, name: 'All five' }} strong />
                </tbody>
              </table>
            </div>
            <p class="subtlest">Without Missouri, which has half the new flags, {pct(f.warnedNoMo)} of new flags were warned.</p>
          </section>

          <details class="acc-more">
            <summary>Details</summary>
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
            </figure>
            <h3 class="h-small">When Outfall and EPA differ</h3>
            <p class="subtle">EPA flagged {int(missedTotal)} quarters Outfall didn’t. The reasons:</p>
            <ul class="why">
              {MISSED.map(([k, title, why]) => <li><span class="num why-n">{int(card.missed[k] || 0)}</span><span><b>{title}.</b> {why}</span></li>)}
            </ul>
            <p class="subtle">Of the {int(f.extraTotal)} quarters Outfall flagged and EPA didn’t, EPA flagged {int(f.extraNext)} the quarter after.</p>
            <p class="subtlest">Every number rebuilds from EPA’s public files with <code>{card.command}</code>; the method is in the repository under eval/.</p>
          </details>

          {onExamples && <button class="btn-link" onClick={onExamples}>See three worked examples from EPA’s records</button>}
        </div>
      </aside>
    </div>
  );
}

function Row({ r, strong }) {
  return (
    <tr class={strong ? 'strong' : ''}>
      <th scope="row">{r.name}</th>
      <td class="r num">{pct(r.shareWarned)}</td>
      <td class="r num">{pct(r.recall)}</td>
      <td class="r num">{pct(r.precision)}</td>
    </tr>
  );
}
