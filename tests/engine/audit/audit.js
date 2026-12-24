// What a program sees of Node's built-in modules, compared: every exported name with its type, a function's length, a
// class's statics and prototype members.
//   node tests/audit/audit.js ENGINE [MODULE] [full]
// lists for each module what ENGINE is missing (-), what is of another kind (~), and which functions seem to do nothing
// though Node's do something (?). Run without ENGINE by either of them, it prints what it sees itself.
'use strict';
const [, , engine, only, full] = process.argv;
const out = {}, idle = {}, extra = ['node:test', 'node:sqlite', 'node:sea', 'node:test/reporters'];
const kind = (d) => !d ? 'none' : !('value' in d) ? 'accessor' : d.value === null ? 'null' : typeof d.value === 'function' ? `function/${d.value.length}` : typeof d.value;
// Whether a function's text says that nothing happens: an empty body, or a bare constant.
const nothing = (f) => {
  let s; try { s = Function.prototype.toString.call(f); } catch { return false; }
  s = s.replace(/\/\*[^]*?\*\/|\/\/.*/g, '').trim(); if (/^class\b|\[native code\]/.test(s)) return false;
  const constant = '(?:undefined|null|true|false|\\d+|\\[\\]|\\{\\}|\\(\\{\\}\\)|\'\'|"")?';
  return new RegExp(`(?:\\)|=>)\\s*\\{\\s*(?:return\\s*)?${constant};?\\s*\\}$`).test(s) || new RegExp(`=>\\s*(?:undefined|null|true|false|\\d+|\\[\\]|\\(\\{\\}\\)|''|"")$`).test(s);
};
const put = (name, d, into) => { into.names[name] = kind(d); if (d && typeof d.value === 'function' && nothing(d.value)) into.idle.push(name); };
const walk = (at, o, into, depth) => {
  for (const k of Reflect.ownKeys(o)) {
    if (typeof k === 'symbol' && !/^Symbol\((Symbol\.|nodejs\.)/.test(String(k))) continue;
    if (typeof o === 'function' && ['length', 'name', 'prototype', 'arguments', 'caller'].includes(k)) continue;
    if (typeof k === 'string' && k[0] === '_') continue;
    const name = at + String(k); put(name, Object.getOwnPropertyDescriptor(o, k), into);
    let v; try { v = depth ? o[k] : undefined; } catch { continue; }
    if (typeof v === 'function') {
      walk(`${name}.`, v, into, 0); const p = v.prototype; if (!p) continue;
      for (const q of Reflect.ownKeys(p)) if (q !== 'constructor' && (typeof q === 'string' ? q[0] !== '_' : /^Symbol\(Symbol\./.test(String(q)))) put(`${name}#${String(q)}`, Object.getOwnPropertyDescriptor(p, q), into);
    } else if (v && typeof v === 'object' && depth > 1 && !Array.isArray(v) && !ArrayBuffer.isView(v) && Object.keys(v).length < 400) walk(`${name}.`, v, into, depth - 1);
  }
};
const dump = () => {
  for (const n of [...process.env.AUDIT_NAMES.split(','), ...extra]) {
    const into = { names: out[n] = {}, idle: idle[n] = [] }; let m;
    try { m = require(n.startsWith('node:') ? n : `node:${n}`); } catch (e) { out[n]['(load)'] = `fails: ${e.code || e.message}`; continue; }
    into.names['(module)'] = typeof m; walk('', m, into, n === 'process' || n === 'module' ? 1 : 2);
  }
  walk('', globalThis, { names: out.globalThis = {}, idle: idle.globalThis = [] }, 1);
  process.stdout.write(JSON.stringify({ out, idle }));
};
const compare = () => {
  const { execFileSync } = require('child_process'), names = require('module').builtinModules.filter((n) => !/^_|^node:|^sys$/.test(n)).join();
  const [node, ours] = [process.execPath, engine].map((e) => JSON.parse(execFileSync(e, [__filename], { env: { ...process.env, AUDIT_NAMES: names, NODE_NO_WARNINGS: '1' }, stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 26 })));
  const total = { names: 0, missing: 0, other: 0, idle: 0 }, some = (l, n) => l.slice(0, full ? undefined : n).join(' ');
  for (const m of Object.keys(node.out)) {
    if (only && only !== m) continue; const missing = [], other = [];
    for (const [k, v] of Object.entries(node.out[m])) {
      total.names++; const w = ours.out[m]?.[k];
      if (w === undefined) { total.missing++; if (!missing.some((x) => k.startsWith(`${x}.`) || k.startsWith(`${x}#`))) missing.push(k); }
      else if (w !== v && w !== 'accessor' && v !== 'accessor') { total.other++; other.push(`${k}: ${v} -> ${w};`); }
    }
    const idle = (ours.idle[m] || []).filter((k) => node.out[m][k] !== undefined && !node.idle[m].includes(k)); total.idle += idle.length;
    if (missing.length || other.length || idle.length) console.log(`== ${m}`); if (missing.length) console.log(`  - ${missing.length}: ${some(missing, 40)}`); if (other.length) console.log(`  ~ ${other.length}: ${some(other, 14)}`); if (idle.length) console.log(`  ? ${idle.length}: ${some(idle, 40)}`);
  }
  console.log(total);
};
if (engine) compare(); else dump();
