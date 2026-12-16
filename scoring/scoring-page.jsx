// "Against EPA": how Outfall's reading compares with EPA's own quarterly flags, on two states it
// was built on and five it never saw.
import './scoring-page.css';
import card from './scorecard.json';

const pct = (x) => `${Math.round(x * 100)}%`;
const k2 = (x) => x.toFixed(2);
const int = (n) => n.toLocaleString('en-US');

const MISSED = [
  ['epa_flagged_prev_q', 'EPA kept a flag from the quarter before', 'EPA’s code stays on until the plant is back in compliance; Outfall reads each quarter fresh.'],
  ['other_limit_breach_only', 'Only daily-maximum or other non-monthly limits broke', 'EPA can flag those (code X); Outfall’s count reads monthly-average limits, as the CFR’s six-month criteria are written.'],
  ['we_flagged_prev_q', 'Outfall’s window closed a quarter earlier', 'Same breaches, read one quarter apart.'],
  ['monthly_breach_below_rule', 'Monthly breaches below the six-month arithmetic', 'EPA flagged with fewer bad months than the published criteria need: a manual decision.'],
  ['no_breach_reported', 'No value over any limit that quarter', 'Nothing in the reports explains EPA’s code.'],
];

export function ScoringPage() {
  const p = card.pooled;
  const maxDist = Math.max(...p.leadDist.map((d) => d[1]));
  const missedTotal = Object.values(card.missed).reduce((a, b) => a + b, 0);
  const extraTotal = Object.values(card.extra).reduce((a, b) => a + b, 0);
  return (
    <section class="score" aria-labelledby="score-title">
      <header>
        <h1 id="score-title">
          On five states Outfall never saw, it read EPA’s flag with agreement <span class="num">{k2(p.kappa)}</span> and warned before <span class="num">{pct(p.shareWarned)}</span> of EPA’s new flags.
        </h1>
        <p class="score-sub">
          The engine was written from the regulation’s text on Ohio and Pennsylvania, then frozen. Missouri, Michigan, California, Illinois and Colorado
          were picked by a rule written down first (10th–14th by EPA quarterly records, FY2025) and run once: <span class="num">{int(card.dmrRows)}</span> monthly
          report values, fiscal years {card.fiscalYears[0]}–{card.fiscalYears[card.fiscalYears.length - 1]}.
        </p>
      </header>

      <ol class="score-facts">
        <li>
          <b class="num">{pct(p.recall)}</b> of the quarters EPA flagged, Outfall flagged too{' '}
          <span class="term" title="Recall, against EPA's quarterly code E or X (significant noncompliance, effluent).">(recall)</span>.
        </li>
        <li>
          <b class="num">{pct(p.precision)}</b> of the quarters Outfall flagged, EPA flagged too{' '}
          <span class="term" title="Precision.">(precision)</span>.
        </li>
        <li>
          Agreement beyond chance <b class="num">{k2(p.kappa)}</b>{' '}
          <span class="term" title="Cohen's kappa. 0 is chance, 1 is perfect. Plain % agreement is not used: EPA flags so few quarters that guessing 'never flagged' would already agree on most of them.">(Cohen’s kappa)</span>,
          over <span class="num">{int(p.n)}</span> permit-quarters.
        </li>
        <li>
          Before <b class="num">{int(p.warned)}</b> of EPA’s <span class="num">{int(p.newFlags)}</span> new flags, Outfall was already at one month or less to go
          when the quarter began, usually for <b class="num">{p.medianLead}</b> month (median). It also warned <b class="num">{p.falsePer100}</b> times per 100 permit-quarters
          that EPA did not then flag.
        </li>
      </ol>

      <figure class="lead">
        <figcaption>How long the warning had been showing before EPA’s new flag (five unseen states)</figcaption>
        <div class="lead-bars">
          {p.leadDist.map(([m, n]) => (
            <div class="lead-row">
              <span class="lead-label num">{m === 6 ? '6+ months' : m === 1 ? '1 month' : `${m} months`}</span>
              <span class="lead-bar" style={{ width: `${(n / maxDist) * 100}%` }} />
              <span class="lead-n num">{int(n)}</span>
            </div>
          ))}
        </div>
        <p class="lead-note">The lookback stops at six months, so “6+” is a floor. Flags with no warning: <span class="num">{int(p.newFlags - p.warned)}</span>.</p>
      </figure>

      <div class="score-table-wrap" tabIndex={0} role="region" aria-label="Every state, scored the same way (scrolls sideways on small screens)">
        <table class="score-table">
          <caption>Every state, scored the same way</caption>
          <thead>
            <tr>
              <th scope="col">State</th>
              <th scope="col">Engine</th>
              <th scope="col" class="r">Permit-quarters</th>
              <th scope="col" class="r"><span class="term" title="Cohen's kappa against EPA's quarterly flag">Agreement</span></th>
              <th scope="col" class="r">EPA agreed with Outfall</th>
              <th scope="col" class="r">Outfall caught EPA’s</th>
              <th scope="col" class="r">Warned before a new flag</th>
              <th scope="col" class="r">False warnings per 100</th>
            </tr>
          </thead>
          <tbody>
            {[...card.held, p, ...card.dev].map((r) => (
              <tr class={r === p ? 'pooled' : r.role === 'built on' ? 'dev' : ''}>
                <th scope="row">{r.name}</th>
                <td>{r.role}</td>
                <td class="r num">{int(r.n)}</td>
                <td class="r num">{k2(r.kappa)}</td>
                <td class="r num">{pct(r.precision)}</td>
                <td class="r num">{pct(r.recall)}</td>
                <td class="r num">{pct(r.shareWarned)}</td>
                <td class="r num">{r.falsePer100}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section class="misses" aria-labelledby="miss-title">
        <h2 id="miss-title">Where Outfall and EPA differ</h2>
        <p>
          EPA flagged <span class="num">{int(missedTotal)}</span> quarters Outfall did not. Each is filed under the first cause that fits, in an order fixed before the run:
        </p>
        <ul>
          {MISSED.map(([key, title, why]) => (
            <li>
              <span class="miss-n num">{int(card.missed[key] || 0)}</span>
              <span><b>{title}.</b> {why}</span>
            </li>
          ))}
        </ul>
        <p>
          Outfall flagged <span class="num">{int(extraTotal)}</span> quarters EPA did not; EPA flagged <span class="num">{int(card.extra.epa_flags_next_q || 0)}</span> of
          those the following quarter.
        </p>
      </section>

      <p class="rebuild">
        Every number here rebuilds from EPA’s public files with <code>{card.command}</code> (any of the seven states). The file hashes and the
        protocol are in the repository under <code>eval/</code>.
      </p>
    </section>
  );
}
