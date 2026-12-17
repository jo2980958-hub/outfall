// One Custom UI bundle; each Forge module renders its own page.
import { render } from 'preact';
import './base.css';
import { context, enableTheme } from './api.js';
import { HomePage } from '../home/home-page.jsx';
import { IssuePage } from '../tracking/issue-page.jsx';
import { RuleBookPage } from '../rulebook/rule-book-page.jsx';
import { AutomationConfigPage } from '../automation/automation-config.jsx';

const PAGES = {
  'outfall-home': HomePage,
  'outfall-panel': IssuePage,
  'outfall-glance': IssuePage,
  'outfall-admin': RuleBookPage,
  'automation-months-to-flag': AutomationConfigPage,
};

async function boot() {
  await enableTheme();
  const ctx = await context();
  document.documentElement.dataset.module = ctx.moduleKey;
  const Page = PAGES[ctx.moduleKey] || HomePage;
  render(<Page context={ctx} />, document.getElementById('app'));
}

boot();
