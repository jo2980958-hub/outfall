"""Add the development web trigger (devtools/ops-trigger.js) for a DEVELOPMENT deploy only.

Usage: python3 devtools/enable-dev-trigger.py && forge deploy -e development
Then `git checkout manifest.yml src/index.js`. The committed manifest never carries it, and
devtools/make-production.py refuses a production deploy while it is present.
"""
from pathlib import Path

root = Path(__file__).resolve().parent.parent
m = (root / 'manifest.yml').read_text()
if 'dev-ops' not in m:
    m = m.replace("  function:\n    - key: resolver\n", "  webtrigger:\n    - key: dev-ops\n      function: dev-ops-fn\n  function:\n    - key: resolver\n", 1)
    m = m.replace("resources:\n", "    - key: dev-ops-fn\n      handler: index.opsTrigger\nresources:\n", 1)
    (root / 'manifest.yml').write_text(m)
i = (root / 'src/index.js').read_text()
if 'opsTrigger' not in i:
    (root / 'src/index.js').write_text(i + "export { opsTrigger } from '../devtools/ops-trigger.js';\n")
print('development web trigger added; do not deploy this to production')
