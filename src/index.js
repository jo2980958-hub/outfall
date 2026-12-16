// Forge entry point. Each feature lives in its own folder at the repo root; this file only
// gathers the handlers the manifest names.
import * as resolverPkg from '@forge/resolver';
import { seedProgress, startSeed, seedConsumer } from '../permits/seed.js';
import { loadPermit, boardRows } from '../permits/store.js';

// @forge/resolver is CommonJS; under "type": "module" its default export arrives nested.
const Resolver = resolverPkg.default?.default ?? resolverPkg.default ?? resolverPkg;
const resolver = new Resolver();
resolver.define('progress', () => seedProgress());
resolver.define('start-seed', () => startSeed());
resolver.define('permit', ({ payload }) => loadPermit(String(payload.npdes || '').toUpperCase()));
resolver.define('board', () => boardRows());

export const handler = resolver.getDefinitions();
export { seedConsumer };
export { opsTrigger } from '../devtools/ops-trigger.js';
