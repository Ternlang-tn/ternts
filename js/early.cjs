'use strict';
// What is done to the source before the rest: names imported from a "constant" module become their values
// (`transform.constModules`), and what of core-js the file needs is imported (`env.mode`).
const { parse } = require('./ast.cjs');
const { Edits } = require('./edits.cjs');

// Parts of a tree that are only types
const TYPES = ['typeAnnotation', 'returnType', 'typeParameters', 'typeArguments', 'typeParams', 'superTypeParams', 'implements', 'typeAnn'];
const only = (n) => n.declare === true || (n.type === 'TsInterfaceDeclaration' || n.type === 'TsTypeAliasDeclaration' || n.type === 'TsNamespaceExportDeclaration' || (n.type === 'ImportDeclaration' && n.typeOnly));
// Each node that runs, the outer ones first; see gives true for what isn't to be gone into.
function walk(n, see) {
  if (Array.isArray(n)) { for (const x of n) if (x && typeof x === 'object') walk(x, see); return; }
  if (n.type && (only(n) || see(n))) return;
  for (const k in n) if (k !== 'span' && n[k] !== null && typeof n[k] === 'object' && !TYPES.includes(k)) walk(n[k], see);
}
const text = (k) => !k ? null : k.type === 'Computed' ? text(k.expression) : k.type === 'Identifier' || k.type === 'StringLiteral' ? k.value : null;

// ---- constants: { module: { name: JavaScript in a string } }
function constants(tree, m, globals, refuse) {
  const values = new Map(), spaces = new Map();
  for (const s of tree.body) {
    if (s.type !== 'ImportDeclaration' || !globals[s.source.value]) continue;
    const from = s.source.value, all = globals[from];
    for (const x of s.specifiers) {
      if (x.type === 'ImportNamespaceSpecifier') { spaces.set(x.local.value, [from, all]); continue; }
      const name = x.type === 'ImportDefaultSpecifier' ? 'default' : (x.imported || x.local).value;
      if (!(name in all)) refuse(`\`transform.constModules\`: ${from} has no \`${name}\``);
      values.set(x.local.value, all[name]);
    }
    m.cut(m.start(s), m.end(s));
  }
  if (!values.size && !spaces.size) return;
  const written = (v) => { const t = String(v).trim(); return /^(-?[\w$.]+|"[^"\\\n]*"|'[^'\\\n]*')$/.test(t) && !t.startsWith('-') ? t : `(${t})`; };
  const put = (n, t) => m.cut(m.start(n), m.end(n), t);
  walk(tree.body, (n) => {
    if (n.type === 'ImportDeclaration') return true;
    if (n.type === 'ExportNamedDeclaration' && !n.source) { for (const s of n.specifiers) if (s.orig && (values.has(s.orig.value) || spaces.has(s.orig.value))) refuse(`\`transform.constModules\`: \`${s.orig.value}\` can't be exported again`); return true; }
    if (n.type === 'MemberExpression' && n.object.type === 'Identifier' && n.object.ctxt === 2 && spaces.has(n.object.value)) {
      const [from, all] = spaces.get(n.object.value), name = text(n.property);
      if (name === null || !(name in all)) refuse(`\`transform.constModules\`: ${from} has no \`${name}\``);
      put(n, written(all[name]));
      return true;
    }
    if (n.type === 'ObjectExpression') for (const p of n.properties) if (p.type === 'Identifier' && p.ctxt === 2 && values.has(p.value)) { put(p, `${p.value}: ${written(values.get(p.value))}`); p.ctxt = 0; }
    if (n.type === 'Identifier' && n.ctxt === 2) {
      if (values.has(n.value)) put(n, written(values.get(n.value)));
      else if (spaces.has(n.value)) refuse(`\`transform.constModules\`: \`${n.value}\` can only be used as \`${n.value}.name\``);
    }
    return false;
  });
}

// ---- core-js, by the lists of the package core-js-compat: `compat` says which modules the targets need, `entries` what
// each of core-js's files is made of
const flat = (s) => s.replace(/-/g, '').toLowerCase();
const indexes = new WeakMap();
function indexOf(entries, level) {
  if (!indexes.has(entries)) indexes.set(entries, {});
  const all = indexes.get(entries);
  if (!all[level]) { const start = `core-js/${level}/`; all[level] = new Map(Object.keys(entries).filter((k) => k.startsWith(start)).map((k) => [flat(k.slice(start.length)), entries[k]])); }
  return all[level];
}
const ITERATE = ['es.array.iterator', 'es.string.iterator', 'web.dom-collections.iterator'];
const SPACES = ['Object', 'Array', 'String', 'Number', 'Math', 'Reflect', 'JSON', 'Date', 'Function', 'RegExp', 'Symbol', 'Promise', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Iterator', 'URL', 'Error', 'ArrayBuffer', 'DataView'];

// The modules of core-js a program uses, by the names in it: of globals, and of whatever members may be methods of its.
function used(tree, entries, level) {
  const index = indexOf(entries, level), found = new Set();
  const add = (list) => { if (list) for (const x of list) found.add(x); return !!list; };
  const global = (name) => {
    const k = flat(name), list = index.get(k) || index.get(`typedarray/${k}`);
    // (Object is there anywhere; Promise and Map are made by core-js, as modules of their names)
    if (list && (list.some((x) => flat(x.replace(/^\w+\./, '')) === k) || /array$/.test(k) && k !== 'array')) add(k === 'promise' || k === 'symbol' ? list.filter((x) => { const [, , part] = x.split('.'); return !part || part === 'description' || !index.has(`${k}/${flat(part)}`); }) : list);     // (what's on these comes by its own name)
  };
  const method = (name) => {
    const k = flat(name);
    add(index.get(`instance/${k}`));
    for (const of of ['array', 'string', 'function', 'number']) add(index.get(`${of}/virtual/${k}`));
    for (const of of ['regexp', 'string', 'date']) add(index.get(`${of}/${k}`));
    if (name === 'finally') add(index.get('promise/finally'));
  };
  const member = (object, name) => {
    if (name === null) return;
    if (object && object.type === 'Identifier' && object.ctxt === 1) {
      if (['window', 'self', 'globalThis', 'global'].includes(object.value)) return global(name);
      if (SPACES.includes(object.value)) { add(index.get(`${flat(object.value)}/${flat(name)}`)); return; }
    }
    method(name);
  };
  walk(tree.body, (n) => {
    switch (n.type) {
      case 'Identifier': if (n.ctxt === 1) global(n.value); return false;
      case 'MemberExpression': member(n.object, text(n.property)); return false;
      case 'VariableDeclarator': case 'AssignmentExpression': {
        const to = n.id || n.left, from = n.id ? n.init : n.right;
        if (to.type === 'ObjectPattern' && from) for (const p of to.properties) if (p.key) member(from, text(p.key));
        return false;
      }
      case 'ObjectPattern': for (const p of n.properties) if (p.key) member(null, text(p.key)); return false;
      case 'ArrayPattern': case 'ForOfStatement': add(ITERATE); if (n.isAwait || n.await) found.add('es.promise'); return false;
      case 'ArrayExpression': if (n.elements.some((x) => x && x.spread)) add(ITERATE); return false;
      case 'CallExpression': if (n.arguments.some((x) => x.spread)) add(ITERATE); if (n.callee.type === 'Import') found.add('es.promise'); return false;
      case 'NewExpression': if ((n.arguments || []).some((x) => x.spread)) add(ITERATE); return false;
      case 'YieldExpression': if (n.delegate) add(ITERATE); return false;
      case 'BinaryExpression': if (n.operator === 'in' && n.left.type === 'StringLiteral') member(n.right, n.left.value); return false;
      default: if (n.async === true) found.add('es.promise'); return false;
    }
  });
  return found;
}

// want: { mode, entries, needed: the modules the targets need, in core-js's order, level, include, exclude }
function polyfills(tree, m, { mode, entries, needed, level, include, exclude }, module) {
  const load = (list) => list.map((x) => module ? `import "core-js/modules/${x}.js";` : `require("core-js/modules/${x}.js");`).join(' ');
  const chosen = (has) => needed.filter((x) => (has(x) || include.includes(x)) && !exclude.some((e) => e === x || (e instanceof RegExp && e.test(x))));
  if (mode === 'entry') {
    const seen = new Set();
    for (const s of tree.body) {
      const e = s.expression, call = s.type === 'ExpressionStatement' && e.type === 'CallExpression' && e.callee.type === 'Identifier' && e.callee.value === 'require' && e.callee.ctxt === 1 && e.arguments.length === 1 && e.arguments[0].expression.type === 'StringLiteral';
      const from = s.type === 'ImportDeclaration' && !s.specifiers.length ? s.source.value : call ? e.arguments[0].expression.value : null;
      const list = from === null ? undefined : entries[from.replace(/(\/index)?(\.js)?$/, '')];
      if (!list) continue;
      const mine = chosen((x) => list.includes(x)).filter((x) => !seen.has(x));
      for (const x of mine) seen.add(x);
      m.cut(m.start(s), m.end(s), load(mine));
    }
    return;
  }
  const all = used(tree, entries, level), list = chosen((x) => all.has(x));
  if (!list.length) return;
  const first = tree.body.find((s) => !(s.type === 'ExpressionStatement' && s.expression.type === 'StringLiteral')) || tree.body[0], at = m.start(first);
  m.cut(at, at, load(list) + ' ');
}

// where each word of src is, as a map of src to itself
const WORDS = /[\w$]+|[^\s\w$]/g;
function itself(src) {
  const { vlq } = require('./print.cjs');
  let line = 0, column = 0;
  return src.split('\n').map((l, row) => {
    let before = 0;
    return Array.from(l.matchAll(WORDS), ({ index: i }) => { const s = `${vlq(i - before)}A${vlq(row - line)}${vlq(i - column)}`; before = column = i; line = row; return s; }).join(',');
  }).join(';');
}

// src with these done, and the mappings from there to src
function early(src, options, { globals, cores, refuse, sourceMap }) {
  const tree = parse(src, options, options.isModule), m = new Edits(src);
  if (globals) constants(tree, m, globals, refuse);
  if (cores) polyfills(tree, m, cores, tree.type === 'Module');
  if (!m.cuts.length) return null;
  m.ready();
  m.render(0, src.length);
  return { code: m.out, mappings: sourceMap ? m.mappings(itself(src)) : null };
}
module.exports = { early };
