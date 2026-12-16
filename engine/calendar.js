// Month and fiscal-quarter arithmetic. EPA's quarterly compliance codes use the federal
// fiscal year (Oct-Sep), so FY2026 Q1 is Oct-Dec 2025.

/**
 * Month index: months since year 0, January = 0. "2025-03" -> 2025*12 + 2.
 * @param {string} ym "YYYY-MM"
 * @returns {number}
 */
export function monthIndex(ym) {
  const [y, m] = ym.split('-').map(Number);
  return y * 12 + m - 1;
}

/**
 * @param {number} i month index
 * @returns {string} "YYYY-MM"
 */
export function monthKey(i) {
  const y = Math.floor(i / 12);
  const m = (i % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
}

/**
 * ECHO dates are MM/DD/YYYY. Returns the month index of the date.
 * @param {string} mdy
 */
export function monthIndexFromEcho(mdy) {
  const [m, , y] = mdy.split('/').map(Number);
  return y * 12 + m - 1;
}

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** @param {number} i @returns {string} e.g. "Mar 2025" */
export function monthLabel(i) {
  return `${SHORT[i % 12]} ${Math.floor(i / 12)}`;
}

/**
 * Fiscal year-quarter code as ECHO writes it: "20261" = FY2026 Q1 (Oct-Dec 2025).
 * @param {number} i month index
 * @returns {string}
 */
export function fiscalQuarter(i) {
  const y = Math.floor(i / 12);
  const mo = (i % 12) + 1;
  const fy = mo >= 10 ? y + 1 : y;
  const q = Math.floor((((mo - 10) % 12) + 12) % 12 / 3) + 1;
  return `${fy}${q}`;
}

/**
 * First month index of a fiscal quarter.
 * @param {string} yq e.g. "20261"
 */
export function quarterStart(yq) {
  const fy = Number(yq.slice(0, 4));
  const q = Number(yq[4]);
  let y = fy - 1;
  let mo = 10 + 3 * (q - 1);
  if (mo > 12) { y += 1; mo -= 12; }
  return y * 12 + mo - 1;
}

/** @param {string} yq */
export function previousQuarter(yq) {
  const fy = Number(yq.slice(0, 4));
  const q = Number(yq[4]);
  return q === 1 ? `${fy - 1}4` : `${fy}${q - 1}`;
}

/** @param {string} yq @returns {string} e.g. "FY2026 Q1 (Oct–Dec 2025)" */
export function quarterLabel(yq) {
  const s = quarterStart(yq);
  return `FY${yq.slice(0, 4)} Q${yq[4]} (${SHORT[s % 12]}–${SHORT[(s + 2) % 12]} ${Math.floor((s + 2) / 12)})`;
}
