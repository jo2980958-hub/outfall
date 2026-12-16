"""Run Outfall's browser tests: start the mock UI server, run Playwright, stop the server.

Usage: python3 e2e/run-e2e.py [extra playwright args]
Writes e2e/out/results.json and prints a count by spec file.
"""
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get('OUTFALL_UI_PORT', '5182'))


def wait_for(port, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        with socket.socket() as s:
            if s.connect_ex(('127.0.0.1', port)) == 0:
                return True
        time.sleep(0.3)
    return False


def main():
    env = dict(os.environ, OUTFALL_UI=f'http://localhost:{PORT}')
    server = subprocess.Popen(['npx', 'vite', '--config', 'ui/vite.config.js', '--mode', 'mock', '--port', str(PORT), '--strictPort', '--bypass-lock'],
                              cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    try:
        if not wait_for(PORT):
            sys.exit('mock UI server did not start')
        run = subprocess.run(['npx', 'playwright', 'test', '--config', 'e2e/playwright.config.js', *sys.argv[1:]], cwd=ROOT, env=env)
    finally:
        server.terminate()
        server.wait(10)
    results = ROOT / 'e2e' / 'out' / 'results.json'
    if results.exists():
        data = json.loads(results.read_text())
        counts = {}
        def walk(suite, file=None):
            f = suite.get('file') or file
            for spec in suite.get('specs', []):
                for t in spec.get('tests', []):
                    st = t['results'][-1]['status'] if t.get('results') else 'skipped'
                    counts.setdefault(f, {}).setdefault(st, 0)
                    counts[f][st] += 1
            for s in suite.get('suites', []):
                walk(s, f)
        for s in data.get('suites', []):
            walk(s)
        print(json.dumps(counts, indent=1))
    sys.exit(run.returncode)


if __name__ == '__main__':
    main()
