# Held-out run log

Why the commits are close together: the protocol was committed at 00:18:57 GMT on 16 Dec 2026 (3bc3fb3). The five states were then sliced from the four national DMR zips (slice files written 00:19:01 to 00:20:19, after the freeze) and scored; the results were committed at 00:21:30 (d668b9c). Scoring all five states takes about a minute on this machine, as the reproduction below shows. History is not rewritten.

## Reproduction run, 2026-12-16 (same code, same inputs)

`node eval/run-heldout.js --out <scratch>` on Node 24, wall clock and peak memory from `/usr/bin/time -v`:

```
Elapsed (wall clock) time (h:mm:ss or m:ss): 1:05.99
Maximum resident set size (kbytes): 833116

MO {"n":11269,"kappa":0.802,"precision":0.769,"recall":0.964,"agree":0.921,"never_flagged":0.757,"tp":2639,"fn":99,"fp":793,"tn":7738} {"share":0.895,"median":1,"fp100":18.5}
MI {"n":6277,"kappa":0.579,"precision":0.629,"recall":0.578,"agree":0.955,"never_flagged":0.941,"tp":214,"fn":156,"fp":126,"tn":5781} {"share":0.383,"median":1,"fp100":4.5}
CA {"n":1774,"kappa":0.661,"precision":0.822,"recall":0.625,"agree":0.915,"never_flagged":0.833,"tp":185,"fn":111,"fp":40,"tn":1438} {"share":0.455,"median":1,"fp100":13.7}
IL {"n":8599,"kappa":0.731,"precision":0.83,"recall":0.734,"agree":0.92,"never_flagged":0.809,"tp":1208,"fn":437,"fp":247,"tn":6707} {"share":0.583,"median":1,"fp100":8.2}
CO {"n":4415,"kappa":0.672,"precision":0.784,"recall":0.743,"agree":0.869,"never_flagged":0.716,"tp":932,"fn":323,"fp":257,"tn":2903} {"share":0.547,"median":1,"fp100":11.3}
pooled {"n":32334,"tp":5178,"fn":1126,"fp":1463,"tn":24567,"agree":0.92,"never_flagged":0.805,"precision":0.78,"recall":0.821,"kappa":0.75} {"tracked":19888,"new_flags":1425,"base_rate":0.072,"warned_before":1010,"share_warned":0.709,"median_lead":1,"mean_lead":1.98,"lead_dist":[[1,671],[2,83],[3,82],[4,55],[5,18],[6,101]],"warnings":3156,"warning_precision":0.32,"times_base_rate":4.5,"false_warnings":2146,"false_per_100":10.8}
```

The pooled block is byte-for-byte identical to `eval/results/metrics.json`.

## Inputs (SHA-256)

```
41dc21e5ef01605bd7a482aa9d5de15c8921346e2f69e2fd8b49ebe7b4048377  MO/dmrs_fy2023_MO.csv.gz
9f7ecfbd6df03b64209a4090d6c27ef866bf87b6898dd0fc112bda1b1de84de2  MO/dmrs_fy2024_MO.csv.gz
fa0eca083f258d0fd73cb93407e5a9d8b338cb00153a7ac4b61f8d45525c243e  MO/dmrs_fy2025_MO.csv.gz
5806102c73c962f5db9cc36b0fb5c6801c7555cb09a38717c361fd2303b858ba  MO/dmrs_fy2026_MO.csv.gz
ec59840b551b3f44577bdf4ac221979421914a45bd9d9d2f1be66bd147e49629  MO/qncr_MO.csv.gz
1801eadc684e0b0c7c038eee6daa8d284cad383cf1a514523c08c9fbf2e29400  MI/dmrs_fy2023_MI.csv.gz
897d6b6b90b1f2ebac2bb6e28dbb4dbd29499156bc27f63e6c998edf289edf7f  MI/dmrs_fy2024_MI.csv.gz
927a3a6465ba411ff8d42dfd1f6861ade45c97de7f419fcbb53f8c2e11d7a331  MI/dmrs_fy2025_MI.csv.gz
0d2fd719cb42a88cac9b6aede081f571312905fb5968b6119dd991fe12943004  MI/dmrs_fy2026_MI.csv.gz
112b96f128a99cecb5772ddc44a2d38a4e482d5307071a8a7a210e96fdd65295  MI/qncr_MI.csv.gz
f458d88876a85040c9d6fc6cda47e153e3f1b33bb5c7f0464639d318ecf9c9ef  CA/dmrs_fy2023_CA.csv.gz
9a89d73120b9afd6f4440a9af57e9eaf3747c025defbc1040477a8fa38dd93cf  CA/dmrs_fy2024_CA.csv.gz
0c84ae3e6ca3e22cd6f23a496ca060199d4592e4feb29b5def737b8d7c33d4e6  CA/dmrs_fy2025_CA.csv.gz
9853f4570f33df53f28684b280a2f13541c06e6891100fcf5b662141c442a681  CA/dmrs_fy2026_CA.csv.gz
1f7e2066f66d91e09437860caf19e6a9f79d35e7cad3d6a11fca89e834df9bc0  CA/qncr_CA.csv.gz
e0ab8e1bcd1009d47d391b0604ce4c344068c81f6a8d721ae4c4f17e54430bc4  IL/dmrs_fy2023_IL.csv.gz
6fdf4b96c187b3f655aefc171ccd2b4ef446f9b746c7244c7ab77a84adf422e6  IL/dmrs_fy2024_IL.csv.gz
35ca43e74356d3497708378ee1dc87d549470529b16ef6afcf57d63ea4aa88c7  IL/dmrs_fy2025_IL.csv.gz
9fe77e0557d479d0a67aa3740e9c4085a4a9f4af098bdc98fb1f5b4992d04d4f  IL/dmrs_fy2026_IL.csv.gz
81b48ae04ec19d54655ebdcad0f9bad4dd5e61aa5fcc7ed290035f9ce5769ce1  IL/qncr_IL.csv.gz
7c86a2b224637088636f24bec7c8089334a648336f76c1ba842dc72005c4ecfd  CO/dmrs_fy2023_CO.csv.gz
e3bfb1c7d963f067f6239884b64406ccf7bc99248578144d5bea2ae6db3f58a1  CO/dmrs_fy2024_CO.csv.gz
b7779b70b9fa4ccca8655533fd1c9321a1076ff99081435c0291270eea1e6a2a  CO/dmrs_fy2025_CO.csv.gz
49c70105d65c195b4d8c0a834356dd953301bb6b207fd50c5595fb32e571b8b2  CO/dmrs_fy2026_CO.csv.gz
2dc8a32cb698cae5b52248e8eb2b3d0e9030ffe152a369d6ee8dc3f19dfaaf29  CO/qncr_CO.csv.gz
```

The national zips these were sliced from are listed with their SHA-256 in `eval/MANIFEST.json`.
