import def, { count, bump as inc, later } from './lib/counter.js';
import * as ns from './lib/counter.js';
import { a, fromB } from './lib/cycle-a.js';
import util from '#util';
import { which } from 'dual';
import dual from 'dual';
import cjs, { named } from 'oldcjs';
import { readFileSync } from 'node:fs';
import path, { basename } from 'node:path';
import { x as star, y, renamed, inner } from './lib/stars.js';
import { waited } from './lib/tla.js';
import { createRequire } from 'module';
export { count as again } from './lib/counter.js';
export const local = 1;
console.log(def.name, def(), count); inc(); console.log(count, ns.count, later);
console.log(Object.keys(ns), typeof ns.default, String(ns[Symbol.toStringTag]), 'nope' in ns);
console.log(a, fromB(), util, which, dual, cjs.named, named);
console.log(typeof readFileSync, basename(import.meta.url), path.sep, basename(import.meta.filename), basename(import.meta.dirname));
console.log(star, y, renamed, inner.x, waited, this === undefined);
const dyn = await import('./lib/counter.js'); console.log(dyn === ns, dyn.count);
const { default: only } = await import('onlyesm'); console.log(only(2));
try { await import('./lib/missing.js'); } catch (e) { console.log(e instanceof Error, 'missing'); }
try { await import('./lib/throws.js'); } catch (e) { console.log(e.message); }
const require = createRequire(import.meta.url); console.log(require('dual').which, require('./lib/data.json').v);
try { count = 5; } catch (e) { console.log(e.name); }
for await (const v of [Promise.resolve(1), 2]) console.log(v);
import('./main.js').then((m) => console.log(m.again, m.local));
