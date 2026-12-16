// One Custom UI bundle; each Forge module renders its own page.
import { render } from 'preact';
import './base.css';
import { context, enableTheme } from './api.js';
import { HomePage } from '../home/home-page.jsx';

const PAGES = {
  'outfall-home': HomePage,
};

async function boot() {
  await enableTheme();
  const ctx = await context();
  const Page = PAGES[ctx.moduleKey] || HomePage;
  render(<Page context={ctx} />, document.getElementById('app'));
}

boot();
