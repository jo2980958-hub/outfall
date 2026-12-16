// Forge entry point. Each feature lives in its own folder at the repo root; this file only
// gathers the handlers the manifest names.
import Resolver from '@forge/resolver';
import { seedProgress, startSeed, seedConsumer } from '../permits/seed.js';
import { loadPermit, boardRows } from '../permits/store.js';

const resolver = new Resolver();
resolver.define('progress', () => seedProgress());
resolver.define('start-seed', () => startSeed());
resolver.define('permit', ({ payload }) => loadPermit(String(payload.npdes || '').toUpperCase()));
resolver.define('board', () => boardRows());

export const handler = resolver.getDefinitions();
export { seedConsumer };
