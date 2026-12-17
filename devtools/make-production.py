"""Check that manifest.yml and src/index.js are production-ready: no development web trigger.

Usage: python3 devtools/make-production.py   (then: npm run ui:build && forge deploy -e production)
"""
from pathlib import Path

root = Path(__file__).resolve().parent.parent
assert 'webtrigger' not in (root / 'manifest.yml').read_text(), 'a web trigger is in manifest.yml'
assert 'opsTrigger' not in (root / 'src/index.js').read_text(), 'a development trigger is exported from src/index.js'
print('manifest.yml and src/index.js are production-ready')
