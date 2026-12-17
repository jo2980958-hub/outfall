// Outfall on a Jira work item. Four kinds of item, four panels:
//   outfall  status, next month's ceiling, the closest limit's last six months
//   over     the worst value over its limit, and the cause with a one-line note
//   24h      the 24-hour report: phone date, written date, reference
//   report   the month's sign-off as a checklist, then the packet
// The glance (outfall-glance) is one line with a lozenge.
import { useEffect, useState } from 'preact/hooks';
import { router } from '@forge/bridge';
import './issue-page.css';
import { call } from '../ui/api.js';
import { Message } from '../ui/icons.jsx';
import { StripCell, rowScale } from '../strip/strip-cell.jsx';
import { monthsPhrase, statusLozenge } from '../strip/words.js';
import { NO_DATA } from '../engine/window.js';
import { outfallView } from './outfall-view.js';
import { errorText, capital, useAction, Outcome, Values, CauseForm, RecordForm, causeLozenge, recordLozenge, ReportLink, complete24h } from './record-forms.jsx';
import { ReportPanel } from './report-panel.jsx';

export { statWords } from './record-forms.jsx';

/**
 * The Outfall page in Jira, from this module's own id:
 * "ari:cloud:ecosystem::extension/<app>/<environment>/static/<module>" -> "/jira/apps/<app>/<environment>".
 * @param {any} ctx
 */
export function outfallPagePath(ctx) {
  const m = /extension\/([^/]+)\/([^/]+)\//.exec(String(ctx?.localId || ''));
  return m ? `/jira/apps/${m[1]}/${m[2]}` : '';
}

function Skeleton() {
  return (
    <div class="issue" aria-busy="true">
      <span class="visually-hidden">Reading Outfall’s record…</span>
      <div class="skeleton" style="height:20px;width:60%" />
      <div class="skeleton" style="height:56px" />
      <div class="skeleton" style="height:32px;width:40%" />
    </div>
  );
}

export function IssuePage({ context: ctx }) {
  const [data, setData] = useState(/** @type {any} */ (null));
  const [error, setError] = useState('');
  const compact = ctx.moduleKey === 'outfall-glance';
  const load = () => call('issue-item').then((d) => { setData(d); setError(''); }).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);

  if (error) {
    return (
      <div class="issue">
        <Message tone="danger" title="Outfall could not read this work item" actions={<button class="btn" onClick={() => { setError(''); setData(null); load(); }}>Try again</button>}>
          <p>{error}</p>
        </Message>
      </div>
    );
  }
  if (!data) return compact ? <div class="issue-glance" aria-busy="true"><span class="skeleton" style="height:16px;width:160px;display:block" /></div> : <Skeleton />;
  const it = data.item;
  if (!it) {
    return compact ? null : (
      <div class="issue"><p class="subtle">This work item is not one of Outfall’s. Outfall opens items when a permit is tracked from the Outfall page.</p></div>
    );
  }
  if (it.kind === 'outfall') return compact ? <OutfallGlance data={data} /> : <OutfallPanel data={data} ctx={ctx} />;
  if (compact) return <ItemGlance data={data} />;
  if (it.kind === 'over') return <OverPanel data={data} reload={load} />;
  if (it.kind === '24h') return <Report24hPanel data={data} reload={load} />;
  return <ReportPanel data={data} reload={load} />;
}

/* ---------- outfall ---------- */

function monthsOf(data) {
  const m = data.status?.monthsToFlag;
  return typeof m === 'number' ? m : typeof data.view?.monthsToFlag === 'number' ? data.view.monthsToFlag : null;
}

/** The glance on a monthly report, an over-the-limit item or a 24-hour report: where it stands, in one line. */
function ItemGlance({ data }) {
  const kind = data.item.kind;
  const [tone, text, what] = kind === 'report'
    ? (data.locked ? ['success', 'Signed off', 'Monthly report'] : data.ready ? ['success', 'Ready to sign off', 'Monthly report'] : ['warning', 'Sign-off blocked', 'Monthly report'])
    : kind === 'over'
      ? (data.investigation?.cause ? ['success', 'Cause recorded', 'Over the limit'] : ['danger', 'Needs a cause', 'Over the limit'])
      : (data.report24h && complete24h(data.report24h) ? ['success', 'On file', '24-hour report'] : ['danger', 'Not on file yet', '24-hour report']);
  return (
    <div class="issue-glance">
      <span class={`lozenge lozenge-${tone}`}>{text}</span>
      <span class="subtle">{what} · {data.monthText}</span>
    </div>
  );
}

function OutfallGlance({ data }) {
  const months = monthsOf(data);
  if (months === null) return null;
  const loz = statusLozenge(months);
  const v = data.view;
  return (
    <div class="issue-glance">
      <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>
      <span class="subtle">
        {v?.target ? <>{capital(v.target)} in {v.next}</> : data.permitName || `Outfall ${data.item.outfall}`}
        {' · '}outfall <span class="num">{data.item.outfall}</span>
      </span>
    </div>
  );
}

function OutfallPanel({ data, ctx }) {
  const { item, view, epa } = data;
  const [permit, setPermit] = useState(/** @type {any} */ (null));
  const [error, setError] = useState('');
  const [nav, runNav] = useAction();
  useEffect(() => {
    call('permit', { npdes: item.npdes })
      .then((p) => (p ? setPermit(p) : setError(`${item.npdes} is not in Outfall's records`)))
      .catch((e) => setError(errorText(e)));
  }, [item.npdes]);
  const months = monthsOf(data);
  const loz = months === null ? null : statusLozenge(months);
  const six = permit ? outfallView(permit, item.outfall) : null;
  const page = outfallPagePath(ctx);
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">Outfall <span class="num">{item.outfall}</span>{data.permitName ? <span class="subtle"> · {data.permitName}</span> : null}</h2>
        {loz && <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>}
      </div>
      {view && months !== null && months !== NO_DATA && (
        <Message tone={months === 0 ? 'danger' : months === 1 ? 'warning' : 'info'} title={monthsPhrase(months)}>
          <p>{view.sentence}</p>
        </Message>
      )}
      <dl class="issue-facts">
        {view && <><dt>Closest limit</dt><dd>{view.limitText}</dd></>}
        {data.status?.asOf && <><dt>Latest month</dt><dd>{data.status.asOf}</dd></>}
        {epa && (
          <>
            <dt>EPA’s latest quarter</dt>
            <dd>{epa.text}{epa.note ? <p class="subtlest issue-note">{epa.note}</p> : null}</dd>
          </>
        )}
      </dl>
      {six && (
        <section class="issue-six" aria-label={`${six.name}, last six months`}>
          <h3 class="h-small">{six.name}, last six months</h3>
          <div class="issue-six-cells">
            {six.row.cells.map((c) => <StripCell cell={c} limit={six.row.limit} farLine={six.row.farLine} scale={rowScale(six.row.cells, six.row.limit)} />)}
          </div>
          <p class="subtlest">Each bar is a month’s average against that month’s own limit. Solid line: the limit. Dashed line: far over it. Dot: EPA counted the value as over.</p>
        </section>
      )}
      {!permit && !error && <div class="skeleton" style="height:96px" aria-hidden="true" />}
      {error && <p class="issue-outcome issue-outcome-error" role="alert">Could not load the permit: {error}</p>}
      {page && (
        <div class="issue-actions">
          <div>
            <button class="btn btn-primary" disabled={nav.busy} onClick={() => runNav(async () => { await router.navigate(page); return 'Opening Outfall…'; })}>Open in Outfall</button>
            <Outcome state={nav} busyText="Opening Outfall…" />
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- over the limit ---------- */

function OverPanel({ data, reload }) {
  const inv = data.investigation;
  const loz = causeLozenge(inv);
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">{inv.name || 'Value'} over the limit · outfall <span class="num">{inv.outfall}</span></h2>
        <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>
      </div>
      <ReportLink data={data} />
      <Values values={inv.values} big />
      <CauseForm key={`${inv.key}-${inv.cause}-${inv.note}`} inv={inv} causes={data.causes} locked={data.locked} primary reload={reload} />
    </div>
  );
}

/* ---------- 24-hour report ---------- */

function Report24hPanel({ data, reload }) {
  const r = data.report24h;
  const loz = recordLozenge(r);
  return (
    <div class="issue">
      <div class="issue-title">
        <h2 class="h-medium">24-hour report · {r.name || 'pollutant'} maximum · outfall <span class="num">{r.outfall}</span></h2>
        <span class={`lozenge lozenge-${loz.tone}`}>{loz.text}</span>
      </div>
      <ReportLink data={data} />
      <Values values={r.values} big />
      <p class="subtle">Record the call and the written report, then close this item. Outfall checks every 24-hour report of the month before the monthly report is signed off.</p>
      <RecordForm key={`${r.key}-${r.phonedOn}-${r.writtenOn}-${r.reference}`} rec={r} today={data.today} locked={data.locked} primary reload={reload} />
    </div>
  );
}
