# Held-out disagreements by cause

States MO, MI, CA, IL, CO, FY2023–FY2026, permit-quarters with at least six months of data before them. Cause classes and their order were fixed in eval/PROTOCOL.md before the run; each disagreement takes the first class that fits. Codes are EPA's quarterly HLRNC (E/X flagged, N/V not flagged; "none" = no QNCR row) for the quarter before, the quarter itself and the quarter after.

## EPA flagged, we did not: 1,126

| Cause | MO | MI | CA | IL | CO | All | Share |
|---|---:|---:|---:|---:|---:|---:|---:|
| Our window met the rule the quarter before and had closed | 46 | 16 | 20 | 73 | 57 | 212 | 18.8% |
| EPA's flag carried over from the quarter before | 24 | 76 | 47 | 207 | 192 | 546 | 48.5% |
| Monthly-average breach, but no 4-of-6 or far-over 2-of-6 window | 11 | 23 | 12 | 31 | 31 | 108 | 9.6% |
| Breaches only on daily-maximum or other non-monthly limits | 15 | 36 | 27 | 113 | 37 | 228 | 20.2% |
| No reported value over any limit that quarter | 3 | 5 | 5 | 13 | 6 | 32 | 2.8% |

**Our window met the rule the quarter before and had closed**
- MO0000361 (MO), FY2023 Q3 (Apr–Jun 2023): EPA E → **E** → R
- MI0003093 (MI), FY2025 Q4 (Jul–Sep 2025): EPA X → **X** → E
- CA0022730 (CA), FY2025 Q1 (Oct–Dec 2024): EPA E → **E** → R
- IL0020974 (IL), FY2025 Q2 (Jan–Mar 2025): EPA E → **E** → E

**EPA's flag carried over from the quarter before**
- MO0055395 (MO), FY2024 Q4 (Jul–Sep 2024): EPA X → **X** → X
- MI0001171 (MI), FY2024 Q2 (Jan–Mar 2024): EPA X → **X** → X
- CA0001309 (CA), FY2023 Q3 (Apr–Jun 2023): EPA X → **X** → R
- IL0000612 (IL), FY2026 Q4 (Jul–Sep 2026): EPA X → **X** → blank

**Monthly-average breach, but no 4-of-6 or far-over 2-of-6 window**
- MO0039721 (MO), FY2024 Q2 (Jan–Mar 2024): EPA V → **E** → N
- MI0001597 (MI), FY2023 Q3 (Apr–Jun 2023): EPA N → **E** → E
- CA0005240 (CA), FY2025 Q4 (Jul–Sep 2025): EPA V → **X** → X
- IL0001724 (IL), FY2025 Q1 (Oct–Dec 2024): EPA N → **X** → X

**Breaches only on daily-maximum or other non-monthly limits**
- MO0004936 (MO), FY2025 Q2 (Jan–Mar 2025): EPA V → **X** → R
- MI0001171 (MI), FY2024 Q1 (Oct–Dec 2023): EPA N → **X** → X
- CA0000809 (CA), FY2024 Q3 (Apr–Jun 2024): EPA V → **X** → N
- IL0000175 (IL), FY2026 Q1 (Oct–Dec 2025): EPA V → **X** → R

**No reported value over any limit that quarter**
- MO0085863 (MO), FY2023 Q4 (Jul–Sep 2023): EPA N → **E** → E
- MI0000175 (MI), FY2026 Q4 (Jul–Sep 2026): EPA V → **E** → none
- CA0048151 (CA), FY2025 Q1 (Oct–Dec 2024): EPA R → **X** → N
- IL0001929 (IL), FY2026 Q2 (Jan–Mar 2026): EPA none → **E** → E

## We flagged, EPA did not: 1,463

| Cause | MO | MI | CA | IL | CO | All | Share |
|---|---:|---:|---:|---:|---:|---:|---:|
| EPA flags the permit the next quarter | 573 | 39 | 21 | 183 | 97 | 913 | 62.4% |
| EPA flagged the quarter before and cleared this one | 15 | 4 | 3 | 6 | 10 | 38 | 2.6% |
| No EPA flag the quarter before or after | 205 | 83 | 16 | 58 | 150 | 512 | 35% |

**EPA flags the permit the next quarter**
- MO0000299 (MO), FY2025 Q4 (Jul–Sep 2025): EPA E → **N** → E
- MI0001414 (MI), FY2025 Q4 (Jul–Sep 2025): EPA V → **V** → E
- CA0003352 (CA), FY2023 Q3 (Apr–Jun 2023): EPA R → **N** → E
- IL0001791 (IL), FY2024 Q4 (Jul–Sep 2024): EPA V → **V** → E

**EPA flagged the quarter before and cleared this one**
- MO0022331 (MO), FY2024 Q4 (Jul–Sep 2024): EPA E → **N** → N
- MI0020222 (MI), FY2025 Q1 (Oct–Dec 2024): EPA X → **N** → N
- CA0053961 (CA), FY2025 Q1 (Oct–Dec 2024): EPA E → **N** → N
- IL0028894 (IL), FY2026 Q3 (Apr–Jun 2026): EPA E → **N** → P

**No EPA flag the quarter before or after**
- MO0004782 (MO), FY2024 Q1 (Oct–Dec 2023): EPA blank → **V** → P
- MI0002020 (MI), FY2023 Q3 (Apr–Jun 2023): EPA N → **N** → N
- CA0023043 (CA), FY2026 Q2 (Jan–Mar 2026): EPA V → **V** → S
- IL0020206 (IL), FY2026 Q2 (Jan–Mar 2026): EPA N → **N** → N

Pooled: n 32,334, κ 0.75, precision 0.78, recall 0.821.
