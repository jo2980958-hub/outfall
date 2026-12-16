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
      <h1 id="cb-title">Three Ohio permits, read from EPA’s own records</h1>
      <ol class="cases">
        {CASES.map((c, i) => <Case c={c} n={i + 1} onOpen={onOpen} />)}
      </ol>
    </section>
  );
}

function Case({ c, n, onOpen }) {
  const [model, setModel] = useState(/** @type {any} */ (null));
  useEffect(() => { call('permit', { npdes: c.npdes }).then((p) => p && setModel(prepare(p))); }, [c.npdes]);
  const at = monthIndex(c.open);
  return (
    <li class="case">
      <p class="case-kind">Case {n} · {c.kind}</p>
      <h2>{c.title}</h2>
      {model && <p class="case-id">{titleCase(model.permit.name)} · <span class="num">{c.npdes}</span> · {quarterLabel(c.quarter)}</p>}
      <ul class="case-facts">{c.facts.map((f) => <li>{f}</li>)}</ul>
      {model && <MiniTimeline model={model} at={at} />}
      <button class="btn btn-primary" onClick={() => onOpen(c.npdes, c.open)}>Open the strip at {monthLabel(at)}</button>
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
      <div class="mini-ends num"><span>{monthLabel(model.first)}</span><span class="mini-key"><i class="k k-1" /> one month away <i class="k k-0" /> arithmetic met <i class="k k-epa" /> EPA flagged</span><span>{monthLabel(model.last)}</span></div>
    </div>
  );
}
