// The casebook: three real permits, each opening on the strip at the month that matters.
import { useEffect, useState } from 'preact/hooks';
import './casebook-page.css';
import { call } from '../ui/api.js';
import { CASES } from './cases.js';
import { prepare } from '../strip/strip-model.js';
import { titleCase, monthLabel, quarterLabel } from '../strip/words.js';
import { monthIndex } from '../engine/calendar.js';
import { NO_DATA } from '../engine/window.js';

/** @param {{ onOpen: (npdes: string, month: string) => void }} props */
export function CasebookPage({ onOpen }) {
  return (
    <section class="casebook" aria-labelledby="cb-title">
      <header class="cb-head"><h1 id="cb-title" class="h-xlarge">Three real permits, three lessons</h1><p class="subtle">Each one is from EPA’s own records and opens at the month that matters.</p></header>
      <ol class="cases">
        {CASES.map((c, i) => <Case c={c} n={i + 1} onOpen={onOpen} />)}
      </ol>
    </section>
  );
}

function Case({ c, n, onOpen }) {
  const [model, setModel] = useState(/** @type {any} */ (null));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    call('permit', { npdes: c.npdes }).then((p) => (p ? setModel(prepare(p)) : setFailed(true))).catch(() => setFailed(true));
  }, [c.npdes]);
  const at = monthIndex(c.open);
  return (
    <li class="case">
      <p class="case-kind"><span class="lozenge lozenge-info">{c.kind}</span></p>
      <h2 class="h-medium">{c.title}</h2>
      {model && <p class="case-id subtlest">{titleCase(model.permit.name)} · <span class="num">{c.npdes}</span> · {quarterLabel(c.quarter)}</p>}
      <ul class="case-facts">{c.facts.map((f) => <li>{f}</li>)}</ul>
      {model && <MiniTimeline model={model} at={at} />}
      {failed && <p class="subtle">This permit's record couldn't be loaded just now. Reload the page to try again.</p>}
      <button class="btn" onClick={() => onOpen(c.npdes, c.open)}>Open at {monthLabel(at)}</button>
    </li>
  );
}

function MiniTimeline({ model, at }) {
  return (
    <div class="mini" role="img" aria-label="Months to EPA flag, month by month, with EPA's flagged quarters">
      <div class="mini-months" style={{ '--n': model.timeline.length }}>
        {model.timeline.map((t) => (
          <span class={`mini-m m-${t.monthsToFlag === NO_DATA ? 'x' : Math.min(t.monthsToFlag, 2)}${t.month === at ? ' m-at' : ''}`} />
        ))}
      </div>
      <div class="mini-q" style={{ '--n': model.timeline.length }}>
        {model.quarters.filter((q) => q.epaFlag).map((q) => (
          <span style={{ gridColumn: `${q.start - model.first + 1} / span 3` }} />
        ))}
      </div>
      <div class="mini-ends num"><span>{monthLabel(model.first)}</span><span class="mini-key"><i class="k k-1" /> one bad month away <i class="k k-0" /> flag due <i class="k k-epa" /> EPA flagged</span><span>{monthLabel(model.last)}</span></div>
    </div>
  );
}
