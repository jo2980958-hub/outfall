// One month of one limit, drawn like a bench-sheet square: the bar is the reported value
// against the limit line (survey orange) and the far-over line (vermilion, dashed).
import { formatValue, monthLabel, nodiWords, nodiShort } from './words.js';

const W = 52;
const H = 56;
const TOP = 2.2; // the cell's scale tops out at 2.2 x the limit

/** @param {{ cell: any, limit: any, farLine: number | null }} props */
export function StripCell({ cell, limit, farLine }) {
  const higherIsWorse = limit.qualifier !== '>=' && limit.qualifier !== '>';
  const L = cell.limitThen ?? limit.limit;
  let ratio = null;
  if (cell.value !== null && cell.value !== undefined && L) {
    ratio = higherIsWorse ? cell.value / L : (cell.value === 0 ? TOP : L / cell.value);
  }
  const y = (r) => H - Math.min(r, TOP) / TOP * (H - 4);
  const state = !cell.reported ? 'none' : cell.far ? 'far' : cell.over ? 'over' : 'within';
  const label = `${monthLabel(cell.month)}: ${cell.reported ? `${formatValue(cell.value)} ${limit.unit}, limit ${formatValue(L)}` : cell.nodi ? nodiWords(cell.nodi) : 'nothing reported'}${
    state === 'far' ? ', far over the limit' : state === 'over' ? ', over the limit' : state === 'within' ? ', within the limit' : ''}${
    cell.epaOver ? '. EPA marked it over the limit.' : cell.reported ? '. EPA did not mark it.' : ''}`;
  const disagree = cell.reported && cell.over !== cell.epaOver;
  return (
    <div class={`cell cell-${state}${disagree ? ' cell-disagree' : ''}`} role="img" aria-label={label} title={label}>
      <span class="cell-month num" aria-hidden="true">{monthLabel(cell.month).slice(0, 3)}</span>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" class="cell-plot">
        {ratio !== null && (
          <rect class="cell-bar" x={W / 2 - 9} width="18" y={y(ratio)} height={H - y(ratio)} />
        )}
        <line class="cell-limit" x1="0" x2={W} y1={y(1)} y2={y(1)} />
        {farLine !== null && <line class="cell-far" x1="0" x2={W} y1={y(1 + farLine / 100)} y2={y(1 + farLine / 100)} />}
        {ratio !== null && ratio > TOP && <path class="cell-clip" d={`M${W / 2 - 9} 6 l9 -5 l9 5`} />}
      </svg>
      <span class="cell-value num">{cell.reported ? formatValue(cell.value) : cell.nodi ? nodiShort(cell.nodi) : '—'}</span>
      <span class="cell-keys" aria-hidden="true">
        <i class={`key key-ours ${cell.over ? 'on' : ''}`} />
        <i class={`key key-epa ${cell.epaOver ? 'on' : ''}`} />
      </span>
    </div>
  );
}
