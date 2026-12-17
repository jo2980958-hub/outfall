// One month of one limit: the bar is the reported value against the limit line (solid) and the
// far-over line (dashed). The value prints in its own unit; "EPA" marks a value EPA counted as over.
import { formatValue, monthLabel, nodiWords, nodiShort, displayScale } from './words.js';

const W = 72;
const H = 88;
const TOP = 2.2; // the scale tops out at 2.2 x the limit

/** A row's display scale: its first reported value's limit and unit. @param {any[]} cells @param {any} limit */
export function rowScale(cells, limit) {
  const first = cells.find((x) => x.reported) || {};
  return displayScale(first.limitThen ?? limit.limit, first.unit || limit.unit);
}

/** @param {{ cell: any, limit: any, farLine: number | null, scale?: { factor: number, unit: string }, big?: boolean }} props */
export function StripCell({ cell, limit, farLine, scale = displayScale(limit.limit, limit.unit), big = false }) {
  const higherIsWorse = limit.qualifier !== '>=' && limit.qualifier !== '>';
  const L = cell.limitThen ?? limit.limit;
  const unit = cell.unit || limit.unit;
  // a value in another unit than the row's (a load among concentrations) prints in its own scale, with its unit
  const own = displayScale(L, unit);
  const otherUnit = own.unit !== scale.unit;
  let ratio = null;
  if (cell.value !== null && cell.value !== undefined && L) {
    ratio = higherIsWorse ? cell.value / L : (cell.value === 0 ? TOP : L / cell.value);
  }
  const y = (r) => H - (Math.min(r, TOP) / TOP) * (H - 4);
  const state = !cell.reported ? 'none' : cell.far ? 'far' : cell.over ? 'over' : 'within';
  const label = `${monthLabel(cell.month)}: ${cell.reported ? `${formatValue(cell.value)} ${unit}, limit ${formatValue(L)} ${unit}` : cell.nodi ? nodiWords(cell.nodi) : 'nothing reported'}${
    state === 'far' ? ', far over the limit' : state === 'over' ? ', over the limit' : state === 'within' ? ', within the limit' : ''}${
    cell.epaOver ? '. EPA counted it as over.' : cell.reported ? '. EPA did not count it as over.' : ''}`;
  const disagree = cell.reported && cell.over !== cell.epaOver;
  return (
    <div class={`cell cell-${state}${disagree ? ' cell-disagree' : ''}${big ? ' cell-big' : ''}`} role="img" aria-label={label} title={label}>
      <span class="cell-month" aria-hidden="true">{big ? monthLabel(cell.month) : monthLabel(cell.month).slice(0, 3)}</span>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" class="cell-plot">
        {ratio !== null && <rect class="cell-bar" x={W / 2 - 12} width="24" y={y(ratio)} height={H - y(ratio)} rx="2" />}
        <line class="cell-limit" x1="0" x2={W} y1={y(1)} y2={y(1)} />
        {farLine !== null && <line class="cell-far-line" x1="0" x2={W} y1={y(1 + farLine / 100)} y2={y(1 + farLine / 100)} />}
        {ratio !== null && ratio > TOP && <path class="cell-clip" d={`M${W / 2 - 12} 7 l12 -6 l12 6`} />}
        {cell.epaOver && <circle class="cell-epa-dot" cx={W - 7} cy={7} r={4} />}
      </svg>
      <span class="cell-value num">{cell.reported ? `${formatValue(cell.value * own.factor)}${otherUnit ? ` ${own.unit}` : ''}` : cell.nodi ? nodiShort(cell.nodi) : '–'}</span>
      {big && cell.reported && <span class="cell-limit-text num">limit {formatValue(L * own.factor)}{otherUnit ? ` ${own.unit}` : ''}</span>}
    </div>
  );
}
