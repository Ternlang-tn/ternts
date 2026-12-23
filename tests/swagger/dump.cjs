// node dump.cjs DIR: runs the compiled fixture and prints the metadata the plugin's code gives,
// with every package replaced by a stand-in.
const path = require('node:path'), Module = require('node:module');
const calls = [], load = Module._load;
const show = (v) => typeof v === 'function' ? (v.prototype === undefined && v.name !== 'BigInt' && v.name !== 'Symbol' ? { type: show(v()) } : v.name) : v instanceof RegExp ? String(v) : Array.isArray(v) ? v.map(show) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, show(x)])) : v;
const STATUS = { ACCEPTED: 202, CREATED: 201 };
const stub = (name) => new Proxy({}, { get: (_, k) => k === '__esModule' ? true : k === 'HttpStatus' ? STATUS : typeof k !== 'string' ? undefined : (...args) => (target, key) => { if (name === '@nestjs/swagger' && key !== undefined && /^Api(Response|Operation|Query|Param)$/.test(k)) calls.push([`${target.constructor.name}.${key}`, k, ...args.map(show)]); } });
Module._load = function (id, ...rest) { return id[0] === '.' || path.isAbsolute(id) ? load.call(this, id, ...rest) : stub(id); };
const out = { models: {}, routes: [] };
for (const f of ['a.dto', 'b.entity']) for (const [n, c] of Object.entries(require(path.resolve(process.argv[2], f + '.js')))) if (typeof c === 'function' && Object.hasOwn(c, '_OPENAPI_METADATA_FACTORY')) out.models[n] = show(c._OPENAPI_METADATA_FACTORY());
require(path.resolve(process.argv[2], 'c.controller.js'));
out.routes = calls.map((c) => JSON.stringify(c)).sort();
console.log(JSON.stringify(out, null, 1));
