// Small pieces of Python behaviour the oracle (data-pipeline/s1_multiyear.py) relies on.
// The eval must print the oracle's numbers to the last digit, so number parsing and
// rounding follow Python, not JavaScript.

const DIGITS = String.raw`\d(?:_?\d)*`;
const PY_FLOAT = new RegExp(
  String.raw`^[+-]?(?:(?:${DIGITS}(?:\.(?:${DIGITS})?)?|\.${DIGITS})(?:[eE][+-]?${DIGITS})?|inf(?:inity)?|nan)$`,
  'i',
);

/**
 * Python's float(x), returning null where Python raises.
 * @param {string | undefined} x
 * @returns {number | null}
 */
export function pyFloat(x) {
  if (x === undefined) return null;
  const s = x.trim();
  if (!PY_FLOAT.test(s)) return null;
  const lower = s.toLowerCase().replace(/^[+-]/, '');
  const neg = s.startsWith('-');
  if (lower.startsWith('inf')) return neg ? -Infinity : Infinity;
  if (lower === 'nan') return NaN;
  return Number(s.replace(/_/g, ''));
}

/**
 * Python's round(x, ndigits): exact decimal value of the double, ties to even.
 * @param {number} x
 * @param {number} nd
 */
export function pyRound(x, nd) {
  if (!Number.isFinite(x)) return x;
  const neg = x < 0;
  const exact = Math.abs(x).toFixed(100); // exact for the magnitudes we round (< 1e21)
  const [ip, fp] = exact.split('.');
  const keep = ip + fp.slice(0, nd);
  const rest = fp.slice(nd);
  let up = false;
  if (rest[0] > '5') up = true;
  else if (rest[0] === '5') {
    const tail = rest.slice(1);
    up = /[1-9]/.test(tail) || Number(keep[keep.length - 1]) % 2 === 1;
  }
  let n = BigInt(keep);
  if (up) n += 1n;
  // Build the decimal string and parse it, so the result is the double nearest the decimal,
  // as Python's round returns.
  const str = n.toString().padStart(nd + 1, '0');
  const dec = nd ? `${str.slice(0, str.length - nd)}.${str.slice(str.length - nd)}` : str;
  const out = Number(dec);
  return neg ? -out : out;
}

/** @param {number[]} xs Python statistics.median */
export function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (n % 2) return s[(n - 1) / 2];
  return (s[n / 2 - 1] + s[n / 2]) / 2;
}

/** @param {number[]} xs Python statistics.mean of integers */
export function mean(xs) {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
