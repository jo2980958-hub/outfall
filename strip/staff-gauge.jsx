// A river staff gauge for months to EPA's flag: the waterline rises as the count falls.
import { NO_DATA } from '../engine/window.js';

/** @param {{ months: number, max?: number, size?: 'row' | 'large' }} props */
export function StaffGauge({ months, max = 2, size = 'row' }) {
  const top = Math.max(max, 2);
  const level = months === NO_DATA ? 0 : Math.max(0, top - Math.min(months, top)) / top;
  const tone = months === 0 ? 'far' : months === 1 ? 'limit' : 'within';
  const ticks = [];
  for (let k = 0; k <= top; k++) ticks.push(k);
  return (
    <svg class={`gauge gauge-${size} gauge-${tone}`} viewBox="0 0 22 60" width={size === 'large' ? 30 : 18} height={size === 'large' ? 82 : 48} aria-hidden="true">
      <rect class="gauge-staff" x="6" y="2" width="10" height="56" />
      <rect class="gauge-water" x="6" y={2 + 56 * (1 - level)} width="10" height={56 * level} />
      {ticks.map((k) => (
        <line class="gauge-tick" x1={k % 2 ? 12 : 6} x2="16" y1={2 + (56 * k) / top} y2={2 + (56 * k) / top} />
      ))}
    </svg>
  );
}
