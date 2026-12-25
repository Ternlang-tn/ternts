'use strict';
// SystemJS modules (System.register) from the ES module ternts wrote. The text stays as it is but where it must change, so
// comments and source maps do too: what the top level declares becomes variables of the function around it, imports are
// assigned by the setters, and whatever assigns an exported name tells _export.
const { parse } = require('./ast.cjs');
const { lines, vlq } = require('./print.cjs');

const quote = JSON.stringify;
const bare = (e) => { while (e.type === 'ParenthesisExpression') e = e.expression; return e; };
// the names a pattern declares or assigns
function targets(p, out = []) {
  if (!p) return out;
  switch (p.type) {
    case 'Identifier': out.push(p); break;
    case 'ParenthesisExpression': targets(bare(p), out); break;
    case 'ArrayPattern': for (const x of p.elements) targets(x, out); break;
    case 'ObjectPattern': for (const x of p.properties) targets(x.type === 'AssignmentPatternProperty' ? x.key : x.type === 'KeyValuePatternProperty' ? x.value : x, out); break;
    case 'RestElement': targets(p.argument, out); break;
    case 'AssignmentPattern': targets(p.left, out); break;
  }
  return out;
}

class Module {
  constructor(src, options) {
    this.src = src;
    this.options = options;
    this.at = (n) => n - 1;                        // a span's place in src
    if (/[^\x00-\x7f]/.test(src)) {
      const places = new Uint32Array(Buffer.byteLength(src) + 1);
      let b = 0, i = 0;
      for (const c of src) { const n = c.codePointAt(0), size = n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4; places[b] = i; b += size; i += c.length; }
      places[b] = i;
      this.at = (n) => places[n - 1];
    }
    this.before = new Map(); this.after = new Map(); this.cuts = [];
    this.vars = new Set(); this.moved = []; this.deps = new Map();
    this.exported = new Map(); this.first = [];        // a local name's exports; what is exported from the start
    this.wait = false; this.kept = false;
    let end = '';
    while (['_export', '_context', '_module', '_old', '_star'].some((x) => src.includes(x + end))) end += '_';
    this.name = (s) => s + end;
  }
  start(n) { return this.at(n.span.start); }
  end(n) { return this.at(n.span.end); }
  put(n, open, close) {
    const a = this.start(n), b = this.end(n);
    this.before.set(a, (this.before.get(a) || '') + open);
    this.after.set(b, close + (this.after.get(b) || ''));
  }
  cut(a, b, text = '') { this.cuts.push([a, b, text]); }

  // ---- exports
  is(n) { return n.ctxt === 2 && this.exported.has(n.value) && !this.imported.has(n.value); }
  // the names one after another: _export("a", _export("b", ...
  open(local) { return this.exported.get(local).map((x) => `${this.name('_export')}(${quote(x)}, `).join(''); }
  close(local) { return ')'.repeat(this.exported.get(local).length); }
  all(names) { return `${this.name('_export')}({ ${names.flatMap((n) => this.exported.get(n.value).map((x) => `${key(x)}: ${n.value}`)).join(', ')} })`; }

  dep(source) { const s = source.value; if (!this.deps.has(s)) this.deps.set(s, []); return this.deps.get(s); }

  // ---- the top level
  run() {
    const tree = parse(this.src, { syntax: 'ecmascript', jsx: this.options.jsx, decorators: true }, true);
    const from = this.name('_module'), out = this.name('_export'), stars = [], named = new Set(), of = (n) => /^[\w$]+$/.test(n) ? `${from}.${n}` : `${from}[${quote(n)}]`;
    const also = (local, name) => { named.add(name); if (this.exported.has(local)) this.exported.get(local).push(name); else this.exported.set(local, [name]); };
    this.imported = new Set();
    for (const s of tree.body) {
      if (s.type === 'ImportDeclaration') {
        if (s.phase && s.phase !== 'evaluation') throw new SyntaxError(`\`import ${s.phase}\` has no form in SystemJS`);
        const to = this.dep(s.source);
        for (const x of s.specifiers) {
          const n = x.local.value;
          this.imported.add(n);
          this.vars.add(n);
          to.push({ local: n, value: x.type === 'ImportNamespaceSpecifier' ? from : x.type === 'ImportDefaultSpecifier' ? of('default') : of((x.imported || x.local).value) });
        }
      } else if (s.type === 'ExportDeclaration') {
        const d = s.declaration;
        for (const n of d.type === 'VariableDeclaration' ? d.declarations.flatMap((v) => targets(v.id)) : [d.identifier]) also(n.value, n.value);
      } else if (s.type === 'ExportDefaultDeclaration') { named.add('default'); if (s.decl.identifier) also(s.decl.identifier.value, 'default'); } else if (s.type === 'ExportDefaultExpression') named.add('default');
      else if (s.type === 'ExportAllDeclaration') stars.push(this.dep(s.source));
      else if (s.type === 'ExportNamedDeclaration') {
        const to = s.source && this.dep(s.source);
        for (const x of s.specifiers) {
          if (x.type === 'ExportNamespaceSpecifier') { named.add(x.name.value); to.push({ as: x.name.value, value: from }); } else if (to) { const as = (x.exported || x.orig).value; named.add(as); to.push({ as, value: of(x.orig.value) }); } else also(x.orig.value, (x.exported || x.orig).value);
        }
      }
    }
    for (const s of tree.body) this.top(s);
    this.visit(tree.body, { outer: true });

    // ---- the text
    const functions = new Set(this.moved.map((m) => m.name)), later = [...named].filter((n) => !this.first.some(([x]) => x === n));
    const whole = [];
    let place = 0;
    for (const m of this.moved.sort((a, b) => a.start - b.start)) { whole.push([place, m.start]); place = m.end; }
    whole.push([place, this.src.length]);
    this.out = ''; this.slices = [];
    this.cuts.sort((a, b) => a[0] - b[0]);
    this.places = [...new Set([...this.before.keys(), ...this.after.keys()])].sort((a, b) => a - b);
    const vars = [...this.vars].filter((v) => !functions.has(v));
    if (this.old) vars.push(this.name('_old'));
    this.out += `System.register([${[...this.deps.keys()].map(quote).join(', ')}], function (${out}, ${this.name('_context')}) {\n    "use strict";\n`;
    if (vars.length) this.out += `    var ${vars.join(', ')};\n`;
    for (const m of this.moved) if (m.name) { this.render(m.start, m.end); this.out += '\n'; }
    const start = [...this.first, ...later.map((x) => [x, 'void 0'])].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([x, v]) => `${key(x)}: ${v}`);
    const nameless = this.moved.find((m) => !m.name);
    if (start.length) {
      this.out += `    ${out}({ ${start.filter((x) => !nameless || x !== 'default: void 0').concat(nameless ? 'default: ' : []).join(', ')}`;
      if (nameless) this.render(nameless.start, nameless.end);
      this.out += ' });\n';
    }
    this.out += `    return {\n        setters: [${[...this.deps.values()].map((to) => this.setter(to, stars.includes(to), named)).join(', ')}],\n        execute: ${this.wait ? 'async ' : ''}function () {\n`;
    for (const [a, b] of whole) this.render(a, b);
    this.out += `${this.out.endsWith('\n') ? '' : '\n'}        }\n    };\n});\n`;
    return this.out;
  }
  setter(to, star, named) {
    if (!to.length && !star) return 'function () {}';
    const from = this.name('_module'), out = this.name('_export'), all = this.name('_star');
    let s = '';
    for (const x of to) s += `\n                ${x.local ? `${x.local} = ${x.value};` : `${out}(${quote(x.as)}, ${x.value});`}`;
    for (const x of to) if (x.local && this.exported.has(x.local)) s += `\n                ${this.all([{ value: x.local }])};`;
    // (what the file exports itself counts, not another module's)
    if (star) s += `\n                var ${all} = {};\n                for (var name in ${from}) if (${quote(['default', '__esModule', ...named])}.indexOf(name) < 0) ${all}[name] = ${from}[name];\n                ${out}(${all});`;
    return `function (${from}) {${s}\n            }`;
  }
  render(a, b) {
    let i = a, c = this.cuts.findIndex((x) => x[0] >= a);
    if (c < 0) c = this.cuts.length;
    const upTo = (end) => { if (end > i) { this.slices.push([i, end, this.out.length]); this.out += this.src.slice(i, end); i = end; } };
    let low = 0, high = this.places.length;
    while (low < high) { const m = (low + high) >> 1; if (this.places[m] < a) low = m + 1; else high = m; }
    for (;;) {
      const p = low < this.places.length && this.places[low] <= b ? this.places[low] : Infinity, cut = c < this.cuts.length && this.cuts[c][0] < b ? this.cuts[c] : null;
      if (p === Infinity && !cut) break;
      if (cut && cut[0] < p) { upTo(cut[0]); this.out += cut[2]; i = Math.max(i, cut[1]); c++; continue; }
      upTo(p);
      if (p > a) this.out += this.after.get(p) || '';
      if (p < b) this.out += this.before.get(p) || '';
      low++;
    }
    upTo(b);
  }
  gone(s) { let b = this.end(s); if (this.src[b] === '\n') b++; this.cut(this.start(s), b); }

  top(s) {
    switch (s.type) {
      case 'ImportDeclaration': case 'ExportAllDeclaration': case 'ExportNamedDeclaration': return this.gone(s);
      case 'FunctionDeclaration': return this.move(s, s, s.identifier.value);
      case 'ClassDeclaration': return this.klass(s, s, s.identifier);
      case 'UsingDeclaration': throw new SyntaxError('`using` at the top level has no form in SystemJS; it needs a target up to es2022');
      case 'ExportDeclaration': {
        const d = s.declaration;
        if (d.type === 'FunctionDeclaration') return this.move(s, d, d.identifier.value);
        if (d.type === 'ClassDeclaration') return this.klass(s, d, d.identifier);
        return d.type === 'VariableDeclaration' && this.cut(this.start(s), this.start(d));
      }
      case 'ExportDefaultDeclaration': {
        const d = s.decl;
        if (d.type === 'ClassExpression') return this.klass(s, d, d.identifier);
        if (d.identifier) return this.move(s, d, d.identifier.value);
        this.cut(this.start(s), this.start(d));
        this.moved.push({ start: this.start(s), end: this.end(s), name: null });      // (in the list of exports it is called `default`, as it should)
        return undefined;
      }
      case 'ExportDefaultExpression': {
        this.cut(this.start(s), this.start(s.expression));
        const e = bare(s.expression), nameless = e.type === 'ArrowFunctionExpression' || (/^(Function|Class)Expression$/.test(e.type) && !e.identifier);
        return nameless ? this.put(s.expression, `${this.name('_export')}({ default: `, ' })') : this.put(s.expression, `${this.name('_export')}("default", `, ')');       // (so it's called `default`)
      }
      default: return undefined;
    }
  }
  move(s, d, name) {
    if (d !== s) this.cut(this.start(s), this.start(d));
    this.moved.push({ start: this.start(s), end: this.end(s), name });
    for (const x of this.exported.get(name) || []) this.first.push([x, name]);
  }
  klass(s, c, id) {
    const a = this.start(s), b = this.start(c);
    if (b > a && !(c.decorators && c.decorators.length)) this.cut(a, b);
    if (!id) return this.put(c, `${this.name('_export')}({ default: `, ' });');
    this.vars.add(id.value);
    const out = this.exported.has(id.value);
    return this.put(c, `${out ? this.open(id.value) : ''}${id.value} = `, `${out ? this.close(id.value) : ''};`);
  }

  // ---- everywhere: how is x's walk (outer: `this` is the module's; unused: nobody takes the value; alone: a statement that isn't in a list)
  visit(n, how) {
    if (Array.isArray(n)) { for (const x of n) if (x && typeof x === 'object') this.visit(x, how); return; }
    const { outer } = how, inside = { outer };
    switch (n.type) {
      case 'VariableDeclaration': this.variables(n, how); break;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'MethodProperty': case 'Constructor': how = { outer: false }; break;
      case 'ClassMethod': case 'PrivateMethod': this.visit(n.key, inside); if (n.function.decorators) this.visit(n.function.decorators, inside); this.visit([n.function.params, n.function.body], { outer: false }); return;
      case 'GetterProperty': case 'SetterProperty': this.visit(n.key, inside); this.children({ ...n, key: null }, { outer: false }); return;
      case 'ClassProperty': case 'PrivateProperty': case 'AutoAccessor': this.visit(n.key, inside); if (n.decorators) this.visit(n.decorators, inside); if (n.value) this.visit(n.value, { outer: false }); return;
      case 'StaticBlock': how = { outer: false }; break;
      case 'ArrowFunctionExpression': { const w = this.wait; this.children(n, inside); this.wait = w; return; }
      case 'ThisExpression': if (outer) this.cut(this.start(n), this.end(n), '(void 0)'); return;
      case 'AwaitExpression': if (outer) this.wait = true; break;
      case 'ExpressionStatement': this.visit(n.expression, { outer, unused: true }); return;
      case 'ForStatement':
        if (n.init) this.visit(n.init, { outer, head: true, unused: true });
        if (n.test) this.visit(n.test, inside);
        if (n.update) this.visit(n.update, { outer, unused: true });
        this.visit(n.body, { outer, alone: true });
        return;
      case 'ForInStatement': case 'ForOfStatement': {
        if (n.await && outer) this.wait = true;
        const d = n.left.type === 'VariableDeclaration', names = targets(d ? n.left.declarations[0].id : n.left).filter((x) => this.is(x));
        if (d && n.left.kind === 'var' && n.left.declarations[0].id && this.mine(n.left)) { this.hoist(n.left); this.cut(this.start(n.left), this.start(n.left.declarations[0])); }
        if (names.length) this.put(n.body, `{ ${this.all(names)}; `, ' }');
        this.visit(d ? n.left.declarations[0].id : n.left, inside);
        this.visit(n.right, inside);
        this.visit(n.body, { outer, alone: true });
        return;
      }
      case 'IfStatement': case 'WhileStatement': case 'DoWhileStatement': case 'LabeledStatement': how = { outer, alone: true }; break;
      case 'ParenthesisExpression': this.visit(n.expression, how); return;
      case 'AssignmentExpression': {
        const names = targets(n.left).filter((x) => this.is(x)), one = bare(n.left);
        if (names.length) {
          if (one.type === 'Identifier') this.put(n, this.open(one.value), this.close(one.value));
          else { const old = this.name('_old'); this.old = true; this.put(n, `(${old} = (`, `), ${this.all(names)}, ${old})`); }
        }
        how = inside;
        break;
      }
      case 'UpdateExpression': {
        const x = bare(n.argument);
        if (x.type === 'Identifier' && this.is(x)) {
          if (n.prefix) this.put(n, this.open(x.value), this.close(x.value));
          else if (how.unused) { this.cut(this.start(n), this.end(n), `${this.open(x.value)}${n.operator}${x.value}${this.close(x.value)}`); return; } else { const old = this.name('_old'); this.old = true; this.put(n, `(${old} = `, `, ${this.all([x])}, ${old})`); }
        }
        how = inside;
        break;
      }
      case 'CallExpression':
        if (n.callee.type === 'Import' && !this.options.keepDynamic) this.cut(this.start(n.callee), this.end(n.callee), `${this.name('_context')}.import`);
        how = inside;
        break;
      case 'MetaProperty': if (n.kind === 'import.meta' && !this.options.keepMeta) this.cut(this.start(n), this.end(n), `${this.name('_context')}.meta`); return;
      default: how = how.alone && n.type !== 'BlockStatement' ? how : inside;
    }
    this.children(n, how);
  }
  children(n, how) { for (const k in n) { const v = n[k]; if (v !== null && typeof v === 'object' && k !== 'span') this.visit(v, how); } }

  // Is it a declaration of the top level itself?
  mine(d) { const [n] = d.declarations.flatMap((v) => targets(v.id)); return n ? n.ctxt === 2 : false; }
  hoist(d) { for (const n of d.declarations.flatMap((v) => targets(v.id))) this.vars.add(n.value); }
  variables(d, how) {
    if (!this.mine(d)) return;
    this.hoist(d);
    const kept = d.declarations.filter((v) => v.init), a = this.start(d);
    if (!kept.length) { if (how.head) this.cut(a, this.end(d.declarations[d.declarations.length - 1])); else if (how.alone) this.cut(a, this.end(d), ';'); else this.gone(d); return; }
    let place = a;
    d.declarations.forEach((v) => {
      if (!v.init) return;
      this.cut(place, this.start(v), v === kept[0] ? '' : ', ');
      place = this.end(v);
      if (v.id.type === 'Identifier') { if (this.is(v.id)) this.put(v, this.open(v.id.value), this.close(v.id.value)); return; }
      const names = targets(v.id).filter((x) => this.is(x));
      this.put(v, 'void (', `)${names.length ? `, ${this.all(names)}` : ''}`);
    });
    const last = this.end(d.declarations[d.declarations.length - 1]);
    if (last > place) this.cut(place, last);
  }
}
const key = (x) => /^[A-Za-z_$][\w$]*$/.test(x) && x !== '__proto__' ? x : x === '__proto__' ? '["__proto__"]' : quote(x);

// The mappings of the module's text, moved to where its parts are now.
function moved(text, m, src) {
  const starts = [0];
  for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
  const slices = m.slices.slice().sort((a, b) => a[0] - b[0]), found = [];
  let s = 0;
  lines(text).forEach((l, row) => { for (const [column, , a, b, name] of l) {
    const p = starts[row] + column;
    while (s < slices.length && slices[s][1] <= p) s++;
    if (s === slices.length) return;
    if (slices[s][0] <= p) found.push([slices[s][2] + p - slices[s][0], a, b, name]);
  } });
  found.sort((a, b) => a[0] - b[0]);
  let out = '', o = 0, start = 0, before = 0, line = 0, column = 0, named = 0, fresh = true;
  for (const [place, a, b, name] of found) {
    for (let i = m.out.indexOf('\n', o); i >= 0 && i < place; i = m.out.indexOf('\n', o)) { out += ';'; o = start = i + 1; before = 0; fresh = true; }
    out += `${fresh ? '' : ','}${vlq(place - start - before)}A${vlq(a - line)}${vlq(b - column)}${name === undefined ? '' : vlq(name - named)}`;
    fresh = false; before = place - start; line = a; column = b;
    if (name !== undefined) named = name;
  }
  return out;
}

// src: an ES module; mappings: from it to its source, or null. options: jsx, keepDynamic, keepMeta.
function system(src, mappings, options = {}) {
  const m = new Module(src, options), code = m.run();
  return { code, mappings: mappings === null ? null : moved(mappings, m, src) };
}

module.exports = { system };
