// Three real Ohio permits from EPA's records. Every fact below is in the bundled ECHO snapshot
// (casebook.test.js checks the numbers against it).

export const CASES = [
  {
    npdes: 'OH0026026',
    open: '2025-09',
    kind: 'Warned before EPA',
    title: 'Lancaster’s wastewater plant: three months of warning',
    facts: [
      'In July 2025 chlorine at outfall 001 came in far over its monthly limit. From that month Outfall counted one bad month to EPA’s flag.',
      'September brought a far-over month for suspended solids too, and October a second one: EPA’s six-month count was met.',
      'EPA flagged the plant for October–December 2025 (FY2026 Q1), three months after the count first reached one.',
    ],
    quarter: '20261',
  },
  {
    npdes: 'OH0006769',
    open: '2023-06',
    kind: 'Flag, then a penalty',
    title: 'Durez Corporation, Kenton: a warning, a flag, a $150,000 order',
    facts: [
      'Carbonaceous BOD at outfall 001 went far over its limit in May 2023, leaving one month to EPA’s flag.',
      'July 2023 was the second far-over month. EPA flagged July–September 2023 (FY2023 Q4).',
      'On 5 September 2023 EPA settled a Class II penalty order with the company for $150,000 (EPA case 05-2023-0341).',
    ],
    quarter: '20234',
  },
  {
    npdes: 'OH0001562',
    open: '2024-06',
    kind: 'Where the two readings differ',
    title: 'Republic Steel, Lorain: two quarters EPA flagged and Outfall did not',
    facts: [
      'Mercury at outfall 102 was far over its monthly limit in May and June 2024. Both readings flag April–June 2024.',
      'EPA kept the flag on for July–September 2024. That quarter’s only monthly-average breach, mercury in September at 3% over, did not complete a six-month count. EPA’s flag carried over from the quarter before: the most common reason the two readings differ.',
      'In April–June 2026 EPA flagged daily-maximum chlorine breaches at outfalls 105 and 614 (code X). Outfall’s count reads monthly averages, as the CFR’s six-month criteria do. In April 2025 EPA had settled a $700,000 civil judicial action with the company.',
    ],
    quarter: '20244',
  },
];
