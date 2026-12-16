// Literal SQL values for multi-row inserts (Forge SQL takes one statement per call; a bound
// statement per row would cost ~100k calls for the snapshot).

/** @param {unknown} v */
export function lit(v) {
  if (v === null || v === undefined || v === '') return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  return `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

/** @param {unknown[]} row */
export function tuple(row) {
  return `(${row.map(lit).join(',')})`;
}

/**
 * Split rows into statements of at most `size` rows.
 * @param {string} head e.g. "REPLACE INTO t (a,b) VALUES"
 * @param {unknown[][]} rows
 * @param {number} [size]
 */
export function batches(head, rows, size = 800) {
  const out = [];
  for (let i = 0; i < rows.length; i += size) out.push(`${head} ${rows.slice(i, i + size).map(tuple).join(',')}`);
  return out;
}
