import { chromium } from '@playwright/test';
const out = '/tmp/claude-1000/s/335733376831/scratchpad/shots';
const b = await chromium.launch({ args: ['--no-sandbox'] });
const jobs = [
  ['all', async p => { await p.getByRole('radio', { name: /^All/ }).click(); }],
  ['spring', async p => { await p.getByRole('button', { name: /Open Spring Creek/ }).click(); }],
  ['milford', async p => { await p.getByRole('radio', { name: /^All/ }).click(); await p.waitForTimeout(500); await p.getByRole('button', { name: /Milford City WWTP/ }).first().click(); }],
  ['examples', async p => { await p.getByRole('button', { name: 'How accurate is this?' }).click(); await p.waitForTimeout(400); await p.getByRole('dialog').getByRole('button', { name: /See three worked examples/ }).click(); }],
  ['loading', null, 'module=outfall-home&seed=loading'],
];
for (const [name, act, q] of jobs) for (const [w,h] of [[1440,1000],[768,1000],[375,900]]) for (const theme of ['light','dark']) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto(`http://localhost:5199/?${q || 'module=outfall-home'}&theme=${theme}`);
  await p.waitForTimeout(1500);
  try { if (act) await act(p); } catch (e) { console.log(name, w, String(e).slice(0,150)); }
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/${name}-${w}-${theme}.png`, fullPage: true });
  // also scroll inner pane full: capture the detail pane element if scrollable
  await p.close();
}
await b.close();
