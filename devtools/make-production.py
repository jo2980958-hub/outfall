"""Remove the development-only web trigger before a production deploy.

Usage: python3 devtools/make-production.py   (then: npm run ui:build && forge deploy -e production)
Edits manifest.yml and src/index.js in place; `git checkout manifest.yml src/index.js` restores them.
"""
import re
from pathlib import Path

root = Path(__file__).resolve().parent.parent
m = (root / 'manifest.yml').read_text()
m = re.sub(r"  webtrigger:\n    - key: dev-ops\n      function: dev-ops-fn\n", "", m)
m = re.sub(r"    - key: dev-ops-fn\n      handler: index.opsTrigger\n", "", m)
assert 'dev-ops' not in m, 'dev web trigger still in manifest'
(root / 'manifest.yml').write_text(m)
i = (root / 'src/index.js').read_text()
i = i.replace("export { opsTrigger } from '../devtools/ops-trigger.js';\n", '')
assert 'opsTrigger' not in i
(root / 'src/index.js').write_text(i)
print('manifest.yml and src/index.js are production-ready (no dev web trigger)')
