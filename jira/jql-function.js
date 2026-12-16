// JQL: issue in outfallsNearFlag(1). Returns JQL over the indexed outfall.status property, so it
// is not capped at a list of ids. Jira hands us the operator and does not negate `not in` itself.

/** @param {{ clause?: { operator?: string, arguments?: string[] } }} args */
export function outfallsNearFlag(args) {
  const n = Number(args.clause?.arguments?.[0]);
  const m = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 1;
  const p = 'issue.property[outfall.status].monthsToFlag';
  if (args.clause?.operator === 'not in') return { jql: `${p} > ${m} OR ${p} IS EMPTY` };
  return { jql: `${p} <= ${m}` };
}
