'use strict';
// ES5, made of the ES2015 that ternts writes: a tree to a tree. Generators are left as they are here; generator.cjs makes
// them functions after that.
const { parse } = require('./ast.cjs');
const { print } = require('./print.cjs');
const { generators, GENERATOR } = require('./generator.cjs');

const NOWHERE = { start: 0, end: 0 };
const node = (type, more) => ({ type, span: NOWHERE, ...more });
const id = (value) => node('Identifier', { ctxt: 0, value, optional: false });
const str = (value) => node('StringLiteral', { value });
const written = (s) => str(s.replace(/\\(?=u[\da-fA-F]{4})/g, '\\\\'));      // (as ast.cjs has strings: a lone \\uD800 is half of a pair)
const num = (value) => node('NumericLiteral', { value });
const list = (elements) => node('ArrayExpression', { elements: elements.map((expression) => expression && (expression.spread !== undefined ? expression : { spread: null, expression })) });
const NULL = node('NullLiteral'), THIS = node('ThisExpression');
const VOID = node('UnaryExpression', { operator: 'void', argument: num(0) });
const call = (callee, ...args) => node('CallExpression', { ctxt: 0, callee: typeof callee === 'string' ? id(callee) : callee, arguments: args.map((expression) => ({ spread: null, expression })), typeArguments: null });
const member = (object, name) => node('MemberExpression', { object, property: typeof name === 'string' ? node('Identifier', { value: name }) : node('Computed', { expression: name }) });
const binary = (left, operator, right) => node('BinaryExpression', { operator, left, right });
const cond = (test, consequent, alternate) => node('ConditionalExpression', { test, consequent, alternate });
const set = (left, right, operator = '=') => node('AssignmentExpression', { operator, left, right });
const seq = (...expressions) => expressions.length === 1 ? expressions[0] : node('SequenceExpression', { expressions });
const does = (expression, span = NOWHERE) => ({ type: 'ExpressionStatement', span, expression });
const vars = (all, span = NOWHERE) => ({ type: 'VariableDeclaration', span, ctxt: 0, kind: 'var', declare: false, declarations: all.map(([name, init]) => node('VariableDeclarator', { id: typeof name === 'string' ? id(name) : name, init: init || null, definite: false })) });
const block = (stmts, span = NOWHERE) => ({ type: 'BlockStatement', span, ctxt: 0, stmts });
const back = (argument, span = NOWHERE) => ({ type: 'ReturnStatement', span, argument: argument || null });
const when = (test, consequent) => node('IfStatement', { test, consequent, alternate: null });
const func = (name, params, stmts, generator = false) => node('FunctionExpression', { identifier: name ? id(name) : null, params: params.map((p) => node('Parameter', { decorators: [], pat: id(p) })), decorators: [], ctxt: 0, body: node('FunctionBody', { stmts }), generator, async: false, typeParameters: null, returnType: null });
const prop = (name, value) => node('KeyValueProperty', { key: node('Identifier', { value: name }), value });
const object = (all) => node('ObjectExpression', { properties: Object.entries(all).map(([k, v]) => prop(k, v)) });

const HELPERS = {
  // a pattern without its groups' names, which `names` has: { name: [number, ...] }
  __regexp: `function __regexp(pattern, flags, names, source) {
    var sym = typeof Symbol === "function" ? Symbol : {};
    function named(r) {
        if (!r) return r;
        r.groups = Object.create(null);
        if (r.indices) r.indices.groups = Object.create(null);
        for (var k in names) for (var i = 0; i < names[k].length; i++) {
            var n = names[k][i];
            if (i === 0 || r[n] !== void 0) { r.groups[k] = r[n]; if (r.indices) r.indices.groups[k] = r.indices[n]; }
        }
        return r;
    }
    function make(re) {
        function own(k, value) { Object.defineProperty(re, k, { value: value, configurable: true, writable: true }); }
        var exec = re.exec;
        own("exec", function (s) { return named(exec.call(re, s)); });
        Object.defineProperty(re, "source", { value: source, configurable: true });
        function C(p, f) { return make(new RegExp(p === re ? pattern : p, f)); }
        if (sym.species) { C[sym.species] = C; own("constructor", C); }
        return re;
    }
    return make(new RegExp(pattern, flags));
}`,
  __check: 'function __check(self, C) { if (!(self instanceof C)) throw new TypeError("Class constructor " + C.name + " cannot be invoked without \'new\'"); }',
  __name: `function __name(f, name) { try { Object.defineProperty(f, "name", { value: typeof name === "symbol" ? name.description ? "[" + name.description + "]" : "" : String(name), configurable: true }); } catch (e) { } return f; }`,
  __key: 'function __key(k) { return typeof k === "symbol" ? k : typeof k === "object" && k !== null || typeof k === "function" ? __key(typeof Symbol === "function" && k[Symbol.toPrimitive] ? k[Symbol.toPrimitive]("string") : String(k)) : String(k); }',
  // [key, "value" | "get" | "set", function ...]
  __members: `function __members(to, all) {
    for (var i = 0; i < all.length; i += 3) {
        var k = __key(all[i]), was = Object.getOwnPropertyDescriptor(to, k), d = { configurable: true, enumerable: false }, kind = all[i + 1], f = all[i + 2];
        if (kind === "value") { d.value = __name(f, k); d.writable = true; }
        else { d.get = was && was.get; d.set = was && was.set; d[kind] = f; try { Object.defineProperty(f, "name", { value: kind + " " + (typeof k === "symbol" ? "[" + k.description + "]" : k), configurable: true }); } catch (e) { } }
        Object.defineProperty(to, k, d);
    }
}`,
  __extends: `function __extends(C, B) {
    if (typeof B !== "function" && B !== null) throw new TypeError("Class extends value " + String(B) + " is not a constructor or null");
    C.prototype = Object.create(B && B.prototype, { constructor: { value: C, writable: true, configurable: true } });
    Object.setPrototypeOf ? Object.setPrototypeOf(C, B || Function.prototype) : C.__proto__ = B || Function.prototype;
}`,
  __up: 'function __up(o) { return Object.getPrototypeOf ? Object.getPrototypeOf(o) : o.__proto__; }',
  // what super(...) does
  __super: `function __super(self, C, args) {
    var B = __up(C), r;
    if (typeof B !== "function") throw new TypeError("Super constructor " + String(B) + " is not a constructor");
    if (typeof Reflect === "object" && Reflect.construct) return Reflect.construct(B, args, self ? self.constructor : C);
    r = B.apply(self, args);
    return r && (typeof r === "object" || typeof r === "function") ? r : self;
}`,
  __made: 'function __made(self) { if (self === void 0) throw new ReferenceError("Must call super constructor in derived class before accessing \'this\' or returning from derived constructor"); return self; }',
  __result: 'function __result(r, self) { if (r && (typeof r === "object" || typeof r === "function")) return r; if (r !== void 0) throw new TypeError("Derived constructors may only return object or undefined"); return __made(self); }',
  __get: `function __get(home, k, self) {
    var d, o = __up(home);
    if (typeof Reflect === "object" && Reflect.get) return Reflect.get(o, k, self);
    for (; o; o = __up(o)) if (d = Object.getOwnPropertyDescriptor(o, k)) return d.get ? d.get.call(self) : d.value;
}`,
  __set: `function __set(home, k, v, self) {
    var d, o = __up(home);
    if (typeof Reflect === "object" && Reflect.set) { if (!Reflect.set(o, k, v, self)) throw new TypeError("Cannot assign to read only property '" + String(k) + "' of object"); return v; }
    for (; o; o = __up(o)) if (d = Object.getOwnPropertyDescriptor(o, k)) { if (d.set) { d.set.call(self, v); return v; } break; }
    self[k] = v;
    return v;
}`,
  __new: 'function __new(C, args) { return typeof Reflect === "object" && Reflect.construct ? Reflect.construct(C, args) : new (Function.prototype.bind.apply(C, [null].concat(args)))(); }',
  __define: `function __define(o, k, v, name) {
    k = __key(k);
    if (name) __name(v, k);
    if (k in o) Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true }); else o[k] = v;
    return o;
}`,
  __accessor: 'function __accessor(o, k, kind, f) { var d = { enumerable: true, configurable: true }, was = Object.getOwnPropertyDescriptor(o, k = __key(k)); d.get = was && was.get; d.set = was && was.set; d[kind] = f; Object.defineProperty(o, k, d); return o; }',
  __template: 'function __template(cooked, raw) { return Object.freeze ? Object.freeze(Object.defineProperty(cooked, "raw", { value: Object.freeze(raw) })) : (cooked.raw = raw, cooked); }',
  __need: 'function __need(v) { if (v === null || v === void 0) throw new TypeError("Cannot destructure " + v); return v; }',
  __const: 'function __const(name) { throw new TypeError("Assignment to constant variable."); }',
  __iterable: 'function __iterable(v) { var f = typeof Symbol === "function" && v !== null && v !== void 0 ? v[Symbol.iterator] : void 0; if (f) return f.call(v); if (typeof Symbol !== "function" && v && typeof v.length === "number") { var i = 0; return { next: function () { return i < v.length ? { value: v[i++], done: false } : { value: void 0, done: true }; } }; } throw new TypeError((typeof v === "object" ? "object" : String(v)) + " is not iterable"); }',
  // the first n of what is iterated, or all of it
  __read: `function __read(v, n) {
    var it, r = [], s, done = false;
    if (Array.isArray(v) && (typeof Symbol !== "function" || v[Symbol.iterator] === [][Symbol.iterator])) return n === void 0 ? v.slice() : v;
    it = __iterable(v);
    var next = it.next;
    try { while (n === void 0 || r.length < n) { done = true; s = next.call(it); if (Object(s) !== s) throw new TypeError("Iterator result " + s + " is not an object"); if (s.done) return r; r.push(s.value); done = false; } }
    finally { if (!done && it["return"]) it["return"](); }
    return r;
}`,
  __spread: 'function __spread(v) { var r = __read(v); for (var i = 0; i < r.length; i++) if (!(i in r)) r[i] = void 0; return r; }',
  // a for-of loop: s starts, n is next, e an error, f the end
  __each: `function __each(v) {
    var it, i = 0, next, done = true, failed = false, error;
    if (Array.isArray(v) && (typeof Symbol !== "function" || v[Symbol.iterator] === [][Symbol.iterator])) return { s: function () { }, n: function () { return i < v.length ? { value: v[i++], done: false } : { value: void 0, done: true }; }, e: function (e) { throw e; }, f: function () { } };
    return {
        s: function () { it = __iterable(v); next = it.next; },
        n: function () { done = true; var s = next.call(it); if (Object(s) !== s) throw new TypeError("Iterator result " + s + " is not an object"); done = s.done; return s; },
        e: function (e) { failed = true; error = e; },
        f: function () { try { if (!done && it["return"] != null) { var r = it["return"](); if (!failed && Object(r) !== r) throw new TypeError(r + " is not an object"); } } finally { if (failed) throw error; } }
    };
}`,
  __each_of: 'function __each_of(v) { var it = __iterable(v), next = it.next; return { next: function (x) { return next.call(it, x); }, get "throw"() { var f = it["throw"]; return f && function (e) { return f.call(it, e); }; }, get "return"() { var f = it["return"]; return f && function (x) { return f.call(it, x); }; } }; }',
  __generator: GENERATOR,
};
const NEEDS = { __accessor: ['__key'], __each_of: ['__iterable'], __members: ['__key', '__name'], __super: ['__up'], __result: ['__made'], __get: ['__up'], __set: ['__up'], __define: ['__key', '__name'], __read: ['__iterable'], __spread: ['__read', '__iterable'], __each: ['__iterable'] };

const FUNCTION = /^(FunctionExpression|FunctionDeclaration|ArrowFunctionExpression|Constructor|MethodProperty|GetterProperty|SetterProperty|ClassMethod)$/;
const LOOP = /^(For|ForIn|ForOf|While|DoWhile)Statement$/;
const key = (n) => `${n.value}#${n.ctxt}`;
const nodes = (n, see) => { for (const k in n) { const v = n[k]; if (k === 'span' || v === null || typeof v !== 'object') continue; if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object') see(x); } else see(v); } };
const has = (n, test, into) => { let found = false; const see = (x) => { if (found) return; if (x.type && test(x)) { found = true; return; } if (x.type && into && !into(x)) return; nodes(x, see); }; see(n); return found; };
const notFunctions = (x) => !(FUNCTION.test(x.type) || x.type === 'ClassExpression' || x.type === 'ClassDeclaration');
const yields = (n) => has(n, (x) => x.type === 'YieldExpression', (x) => !FUNCTION.test(x.type));
const bare = (e) => { while (e.type === 'ParenthesisExpression') e = e.expression; return e; };
const patOf = (p) => p.type === 'Parameter' ? p.pat : p;
function bound(p) {
  switch (p.type) {
    case 'Identifier': return [p];
    case 'ObjectPattern': return p.properties.flatMap((x) => x.type === 'KeyValuePatternProperty' ? bound(x.value) : x.type === 'AssignmentPatternProperty' ? [x.key] : bound(x.argument));
    case 'ArrayPattern': return p.elements.flatMap((x) => x ? bound(x) : []);
    case 'RestElement': return bound(p.argument);
    case 'AssignmentPattern': return bound(p.left);
    default: return [];
  }
}
const scoped = (s) => s.type === 'VariableDeclaration' && s.kind !== 'var' ? s.declarations.flatMap((v) => bound(v.id)) : s.type === 'ClassDeclaration' || s.type === 'FunctionDeclaration' ? [s.identifier] : [];

// kind: 'top', 'function', 'arrow', or 'loop' for the body of a loop that became a function; the last two have the `this`
// and `arguments` of their owner
class Context {
  constructor(kind, outer, more) {
    this.kind = kind; this.outer = outer; this.temps = []; this.jumps = []; this.depth = 0;
    this.owner = kind === 'arrow' || kind === 'loop' ? outer.owner : this;
    Object.assign(this, more);
  }
}

class Lower {
  constructor(tree) {
    this.taken = new Set(); this.names = new Map(); this.consts = new Set(); this.helpers = new Set(); this.templates = [];
    nodes(tree, function see(n) { if (n.type === 'Identifier') { if (n.ctxt) this.taken.add(n.value); return; } if (n.generator) this.generators = true; nodes(n, see.bind(this)); }.bind(this));
    this.analyse(tree);
    this.c = new Context('top', null, {});
    this.strict = tree.type === 'Module' || directives(tree.body).includes('use strict');
    const body = this.list(tree.body), first = directives(body).length;
    const all = [...body.slice(0, first), ...this.start(this.c), ...body.slice(first)];
    this.tree = { ...tree, body: this.templates.length ? [...all.slice(0, first), vars(this.templates.map((t) => [t])), ...all.slice(first)] : all };
  }
  fresh(name) {
    const base = '_' + name.replace(/^_+/, '');
    let s = base;
    for (let i = 1; this.taken.has(s) || s === '_'; i++) s = base + i;
    this.taken.add(s);
    return s;
  }
  help(name) { this.helpers.add(name); return name; }
  temp(name) { const s = this.fresh(name); this.c.temps.push(s); return s; }

  // Names of blocks that mean something else elsewhere in the same function get another name, since all are vars after this.
  analyse(tree) {
    const go = (fn, params, body, own) => {
      const mine = new Map(), free = new Set();
      const add = (n, inBlock) => mine.set(key(n), [n.value, inBlock]);
      for (const p of params) for (const b of bound(patOf(p))) add(b, false);
      if (own) add(own, false);
      const see = (n, deep) => {
        if (n.type === 'Identifier') { if (n.ctxt) free.add(key(n)); return; }
        if (FUNCTION.test(n.type)) {
          if (n.type === 'FunctionDeclaration') add(n.identifier, deep);
          const f = n.function || n;
          if (n.key) see(n.key, deep);
          for (const k of go(n, f.params || [], f.body, n.type === 'FunctionExpression' ? n.identifier : null)) free.add(k);
          return;
        }
        if (n.type === 'VariableDeclaration') for (const v of n.declarations) for (const b of bound(v.id)) { add(b, n.kind !== 'var' && deep); if (n.kind === 'const') this.consts.add(key(b)); }
        else if (n.type === 'ClassDeclaration') add(n.identifier, deep);
        else if (n.type === 'ClassExpression' && n.identifier) { add(n.identifier, false); this.consts.add(key(n.identifier)); }
        else if (n.type === 'CatchClause' && n.param) for (const b of bound(n.param)) add(b, n.param.type !== 'Identifier');
        const inner = deep || /^(BlockStatement|SwitchStatement|For\w*Statement)$/.test(n.type);
        nodes(n, (x) => see(x, inner));
      };
      for (const p of params) see(p, false);
      if (body) { if (body.stmts) body.stmts.forEach((s) => see(s, false)); else if (Array.isArray(body)) body.forEach((s) => see(s, false)); else see(body, false); }
      const by = new Map();
      for (const [k, [name]] of mine) by.set(name, [...(by.get(name) || []), k]);
      const outside = new Set([...free].filter((k) => !mine.has(k)));
      const others = new Set([...outside].map((k) => k.slice(0, k.lastIndexOf('#'))));
      for (const [k, [name, inBlock]] of mine) {
        if (!inBlock || (by.get(name).length === 1 && !others.has(name))) continue;
        let s = name;
        for (let i = 1; this.taken.has(s); i++) s = name + i;
        this.taken.add(s);
        this.names.set(k, s);
        by.set(name, by.get(name).filter((x) => x !== k));
      }
      return outside;
    };
    go(tree, [], tree.body, null);
  }
  name(n) { return this.names.get(key(n)) || n.value; }

  // ---- this, arguments, new.target, super
  self() {
    const { c } = this, { owner } = c;
    if (owner.derived) return owner.sure ? id(owner.derived) : call(this.help('__made'), id(owner.derived));
    return c === owner ? THIS : id(owner.self || (owner.self = this.fresh('this')));
  }
  raw() { const { c } = this, { owner } = c; return c === owner ? THIS : id(owner.raw || (owner.raw = this.fresh('self'))); }
  args() { const { c } = this, { owner } = c; return c === owner && !owner.generator ? id('arguments') : id(owner.args || (owner.args = this.fresh('arguments'))); }
  target() {
    const { c } = this, { owner } = c, value = owner.ctor ? member(THIS, 'constructor') : owner.named ? cond(binary(THIS, 'instanceof', id(owner.named)), member(THIS, 'constructor'), VOID) : VOID;
    if (c === owner || value === VOID) return value;
    if (!owner.target) { owner.target = this.fresh('newtarget'); owner.targetIs = value; }
    return id(owner.target);
  }
  key(p) { return p.type === 'Computed' ? this.e(p.expression) : str(p.value); }
  super(k) { return call(this.help('__get'), this.c.owner.home(), k, this.self()); }

  // what a function begins with: the names it needs
  start(c) {
    const all = [];
    if (c.temps.length) all.push([...c.temps.map((t) => [t])]);
    if (c.self) all.push([[c.self, THIS]]);
    if (c.raw) all.push([[c.raw, THIS]]);
    if (c.args) all.push([[c.args, id('arguments')]]);
    if (c.target) all.push([[c.target, c.targetIs]]);
    return all.length ? [vars(all.flat())] : [];
  }

  // n: a function's node; its parameters and body in ES5
  function(n, kind, more = {}) {
    const outer = this.c, c = this.c = new Context(kind, outer, { generator: !!n.generator, ...more });
    const params = [], before = [], own = id('arguments');
    let late = false;
    (n.params || []).forEach((q, i) => {
      const p = patOf(q), at = (init) => member(own, num(i));
      if (p.type === 'Identifier' && !late) { params.push({ ...q }); return; }
      if (p.type === 'RestElement') {
        late = true;
        const rest = this.fresh('rest'), k = this.fresh('key'), of = member(own, 'length');
        before.push(node('ForStatement', { init: vars([[rest, list([])], [k, num(i)]]), test: binary(id(k), '<', of), update: node('UpdateExpression', { operator: '++', prefix: false, argument: id(k) }), body: does(call(member(id(rest), 'push'), member(own, id(k)))) }));
        before.push(this.declared(p.argument, id(rest)));
        return;
      }
      if (p.type === 'AssignmentPattern') {
        late = true;
        const value = cond(binary(binary(member(own, 'length'), '>', num(i)), '&&', binary(at(), '!==', VOID)), at(), this.standby(p.right, p.left));
        before.push(this.declared(p.left, value, p.span));
        return;
      }
      if (late) { before.push(this.declared(p, cond(binary(member(own, 'length'), '>', num(i)), at(), VOID))); return; }
      const t = this.fresh('param');
      params.push(node('Parameter', { decorators: [], pat: id(t) }));
      before.push(this.declared(p, id(t)));
    });
    let stmts = n.body.type === 'FunctionBody' || n.body.type === 'BlockStatement' ? n.body.stmts : [{ type: 'ReturnStatement', span: n.body.span, argument: n.body }];
    const said = directives(stmts), strict = this.strict;
    this.strict = strict || said.includes('use strict');
    let body = this.list(stmts);
    if (more.end) body.push(...more.end(body));
    const top = body.slice(0, said.length);
    body = body.slice(said.length);
    const pre = [...this.start(c), ...before];
    this.strict = strict;
    this.c = outer;
    const made = { params, body: { type: 'FunctionBody', span: n.body.span, stmts: n.generator ? [...top, ...body] : [...top, ...pre, ...body] }, generator: !!n.generator, async: false, decorators: [], ctxt: 0, typeParameters: null, returnType: null };
    return n.generator ? { ...made, pre } : made;
  }

  // ---- classes
  klass(n, hint) {
    const outer = this.c, c = this.c = new Context('arrow', outer, {});
    const name = n.identifier ? this.name(n.identifier) : hint && !this.taken.has(hint) && /^[\w$]+$/.test(hint) ? hint : this.fresh(hint || 'class');
    const parent = n.superClass ? this.fresh('super') : null, strict = this.strict, stmts = [], proto = [], own = [], keys = [];
    this.strict = true;
    const home = (isStatic) => () => isStatic ? id(name) : member(id(name), 'prototype');
    let ctor = null;
    for (const m of n.body) {
      if (m.type === 'Constructor') { ctor = m; continue; }
      if (m.type !== 'ClassMethod') { if (m.type === 'EmptyStatement') continue; throw new SyntaxError(`${m.type} in a class for ES5`); }
      let k = m.key.type === 'Computed' ? null : m.key.type === 'Identifier' ? str(m.key.value) : this.e(m.key);
      if (!k) {
        if (yields(m.key)) { this.c = outer; const t = this.temp('key'); keys.push(set(id(t), this.e(m.key.expression))); this.c = c; k = id(t); } else k = this.e(m.key.expression);
      }
      const f = this.function(m.function, 'function', { home: home(m.isStatic) });
      (m.isStatic ? own : proto).push(k, str(m.kind === 'method' ? 'value' : m.kind === 'getter' ? 'get' : 'set'), node('FunctionExpression', { identifier: null, ...f, span: m.span }));
    }
    const check = does(call(this.help('__check'), THIS, id(name))), derived = parent ? this.fresh('this') : null;
    let made;
    if (!ctor) made = { ...func(name, [], parent ? [check, back(call(this.help('__super'), THIS, id(name), id('arguments')))] : [check]) };
    else {
      const body = ctor.body.stmts, at = body.findIndex((s) => s.type === 'ExpressionStatement' && s.expression.type === 'CallExpression' && s.expression.callee.type === 'Super');
      const more = { ctor: true, home: home(false), cls: name, derived, sure: false, over: at };
      if (derived) more.end = (b) => { const last = b[b.length - 1]; return last && last.type === 'ReturnStatement' ? [] : [back(at >= 0 ? id(derived) : call(this.help('__made'), id(derived)))]; };
      const f = this.function({ ...ctor, generator: false }, 'function', more), first = directives(f.body.stmts).length;
      if (derived) f.body.stmts.splice(first, 0, vars([[derived]]));
      f.body.stmts.splice(first, 0, check);
      made = { ...func(name, [], []), ...f, span: ctor.span };
    }
    if (!strict) stmts.push(does(str('use strict')));
    if (parent) stmts.push(does(call(this.help('__extends'), id(name), id(parent))));
    stmts.push({ ...made, type: 'FunctionDeclaration', declare: false, identifier: n.identifier ? { ...n.identifier, value: name } : id(name) });
    if (hint && !n.identifier && hint !== name) stmts.push(does(call(this.help('__name'), id(name), str(hint))));
    if (proto.length) stmts.push(does(call(this.help('__members'), member(id(name), 'prototype'), list(proto))));
    if (own.length) stmts.push(does(call(this.help('__members'), id(name), list(own))));
    stmts.push(back(id(name)));
    const said = strict ? 0 : 1;
    stmts.splice(said, 0, ...this.start(c));
    this.strict = strict;
    this.c = outer;
    const e = { ...call(func(null, parent ? [parent] : [], stmts), ...(parent ? [this.e(n.superClass)] : [])), span: n.span };
    return keys.length ? seq(...keys, e) : e;
  }

  // ---- patterns: put(target, value) for each name or place in p, from v
  spread(p, v, put, own) {
    const keep = (x, name) => { if (x.kept) return x; const t = { ...id(this.fresh(name)), kept: true }; put(t, x, true); return t; };
    switch (p.type) {
      case 'AssignmentPattern': {
        const t = keep(v, 'value');
        return this.spread(p.left, cond(binary(t, '===', VOID), this.standby(p.right, p.left), t), put, own);
      }
      case 'ObjectPattern': {
        if (!p.properties.length) { put(id(this.fresh('none')), call(this.help('__need'), v), true); return; }
        const plain = v.type === 'Identifier' && own && !own.has(v.value) ? v : keep(v, 'ref');
        for (const x of p.properties) {
          if (x.type === 'AssignmentPatternProperty') { const of = member(plain, x.key.value), to = { ...x.key }; this.spread(x.value ? { type: 'AssignmentPattern', span: x.span, left: to, right: x.value } : to, of, put, own); continue; }
          if (x.type === 'KeyValuePatternProperty') { this.spread(x.value, x.key.type === 'Identifier' ? member(plain, x.key.value) : member(plain, x.key.type === 'Computed' ? this.e(x.key.expression) : this.e(x.key)), put, own); continue; }
          throw new SyntaxError('the rest of an object in a pattern for ES5');
        }
        return;
      }
      case 'ArrayPattern': {
        const n = p.elements.length, rest = n && p.elements[n - 1] && p.elements[n - 1].type === 'RestElement', t = keep(call(this.help('__read'), v, ...(rest ? [] : [num(n)])), 'ref');
        p.elements.forEach((x, i) => { if (x) x.type === 'RestElement' ? this.spread(x.argument, call(member(t, 'slice'), num(i)), put, own) : this.spread(x, member(t, num(i)), put, own); });
        return;
      }
      default: return put(p, v);
    }
  }
  // a default value: a function gets the name of what it's for
  standby(n, to) {
    const e = this.e(n, to.value), f = bare(n);
    return to.type === 'Identifier' && (f.type === 'ArrowFunctionExpression' || (f.type === 'FunctionExpression' && !f.identifier)) ? call(this.help('__name'), e, str(to.value)) : e;
  }
  declared(p, v, span) {
    const all = [], own = new Set(bound(p).map((b) => this.name(b)));
    this.spread(p, v, (to, value) => all.push([to.kept || !to.ctxt ? to : { ...to, value: this.name(to), typeAnnotation: null }, value]), own);
    return vars(all, span);
  }

  // var a = 1 ... as a declaration; in a loop's function, where the vars are its owner's, as an expression
  variables(d, head) {
    const { c } = this, looped = d.kind !== 'var' && !head && (c.jumps.some((j) => j.loop));
    const out = c.kind === 'loop' && d.kind === 'var', all = [];
    for (const v of d.declarations) {
      if (v.id.type === 'Identifier') { const init = v.init ? this.e(v.init, v.id.value) : looped ? VOID : null; all.push([{ ...v.id, value: this.name(v.id) }, init]); continue; }
      const made = this.declared(v.id, this.e(v.init));
      all.push(...made.declarations.map((x) => [x.id, x.init]));
    }
    if (!out) return vars(all, d.span);
    this.hoist(all.map(([n]) => n.value));
    const values = all.filter(([, v]) => v).map(([n, v]) => set(n, v));
    return values.length ? seq(...values) : null;
  }
  hoist(names) { let { c } = this; while (c.kind === 'loop') c = c.outer; for (const n of names) if (!c.temps.includes(n) && !(c.known || (c.known = new Set())).has(n)) c.temps.push(n); }

  // ---- statements
  list(stmts) {
    const out = [], first = [], { c } = this, inner = c.depth > 0;
    c.depth++;
    stmts.forEach((s, i) => {
      if (s.type === 'FunctionDeclaration' && inner) { first.push(vars([[{ ...s.identifier, value: this.name(s.identifier) }, { ...this.e({ ...s, type: 'FunctionExpression' }), identifier: { ...s.identifier, value: this.name(s.identifier) } }]], s.span)); return; }
      out.push(...this.s(s));
      if (c.derived && c.depth === 1 && i === c.over) c.sure = true;
    });
    c.depth--;
    return [...first, ...out];
  }
  one(s) { this.c.depth++; const all = this.s(s); this.c.depth--; return all.length === 1 && all[0].type !== 'VariableDeclaration' ? all[0] : all.length ? block(all, s.span) : node('EmptyStatement'); }

  s(n) {
    switch (n.type) {
      case 'VariableDeclaration': { const d = this.variables(n); return d ? [d.type === 'VariableDeclaration' ? d : does(d, n.span)] : []; }
      case 'FunctionDeclaration': return [{ ...n, identifier: { ...n.identifier, value: this.name(n.identifier) }, ...this.function(n, 'function', { named: this.name(n.identifier) }) }];
      case 'ClassDeclaration': return [vars([[{ ...n.identifier, value: this.name(n.identifier) }, this.klass(n)]], n.span)];
      case 'ExportDeclaration': { const [d] = this.s(n.declaration); return [{ ...n, declaration: d }]; }
      case 'ExportDefaultDeclaration':
        if (n.decl.type === 'ClassExpression') return n.decl.identifier ? [vars([[n.decl.identifier, this.klass(n.decl)]], n.span), { type: 'ExportDefaultExpression', span: n.span, expression: n.decl.identifier }] : [{ type: 'ExportDefaultExpression', span: n.span, expression: this.klass(n.decl, 'default') }];
        return [{ ...n, decl: { ...n.decl, ...this.function(n.decl, 'function', { named: n.decl.identifier && n.decl.identifier.value }) } }];
      case 'ExportDefaultExpression': return [{ ...n, expression: this.e(n.expression) }];
      case 'ImportDeclaration': case 'ExportNamedDeclaration': case 'ExportAllDeclaration': case 'EmptyStatement': case 'DebuggerStatement': return [n];
      case 'BlockStatement': return [{ ...n, stmts: this.list(n.stmts) }];
      case 'ExpressionStatement': return n.expression.type === 'StringLiteral' ? [n] : [{ ...n, expression: this.e(n.expression) }];
      case 'IfStatement': return [{ ...n, test: this.e(n.test), consequent: this.one(n.consequent), alternate: n.alternate && this.one(n.alternate) }];
      case 'LabeledStatement': {
        const labels = [];
        let b = n;
        for (; b.type === 'LabeledStatement'; b = b.body) labels.push(b.label.value);
        if (LOOP.test(b.type)) return this.loop(b, labels);
        this.c.jumps.push({ labels });
        const body = this.one(b);
        this.c.jumps.pop();
        return [labels.reduceRight((x, l) => node('LabeledStatement', { label: id(l), body: x }), body)];
      }
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': case 'WhileStatement': case 'DoWhileStatement': return this.loop(n, []);
      case 'SwitchStatement': {
        const discriminant = this.e(n.discriminant);
        this.c.jumps.push({ labels: [], swap: true });
        const cases = n.cases.map((c) => ({ ...c, test: c.test && this.e(c.test), consequent: this.list(c.consequent) }));
        this.c.jumps.pop();
        // (a function is there from the start, whichever case is taken)
        const first = [];
        n.cases.forEach((c, i) => { const k = c.consequent.filter((s) => s.type === 'FunctionDeclaration').length; first.push(...cases[i].consequent.splice(0, k)); });
        return [...first, { ...n, discriminant, cases }];
      }
      case 'TryStatement': {
        const block_ = { ...n.block, stmts: this.list(n.block.stmts) };
        let { handler } = n;
        if (handler) {
          const p = handler.param, plain = !p || p.type === 'Identifier', name = plain ? null : this.fresh('error');
          const first = plain ? [] : [this.declared(p, id(name))], stmts = this.list(handler.body.stmts);
          handler = { ...handler, param: p ? plain ? p : id(name) : id(this.fresh('error')), body: { ...handler.body, stmts: [...first, ...stmts] } };
        }
        return [{ ...n, block: block_, handler, finalizer: n.finalizer && { ...n.finalizer, stmts: this.list(n.finalizer.stmts) } }];
      }
      case 'ReturnStatement': return [this.back(n.argument && this.e(n.argument), n.span)];
      case 'BreakStatement': case 'ContinueStatement': return [this.jump(n.type === 'BreakStatement', n.label && n.label.value, n.span)];
      default: return [this.any(n)];
    }
  }
  back(value, span) {
    const { c } = this;
    if (c.kind === 'loop') { c.exits.add('return'); return back(object({ v: value || VOID }), span); }
    if (c.derived) return back(value ? call(this.help('__result'), value, id(c.derived)) : this.self(), span);
    return back(value, span);
  }
  jump(leave, label, span) {
    const { c } = this, plain = { type: leave ? 'BreakStatement' : 'ContinueStatement', span, label: label ? id(label) : null };
    if (label ? c.jumps.some((j) => j.labels.includes(label)) : c.jumps.some((j) => j.loop || (leave && j.swap)) || c.kind !== 'loop') return plain;
    const mine = !label || c.labels.includes(label);
    if (mine && !leave) return c.outs.length ? block([...c.outs.map(([to, from]) => does(set(id(to), id(from)))), back(null, span)]) : back(null, span);
    const word = mine ? 'break' : `${leave ? 'break' : 'continue'}|${label}`;
    c.exits.add(word);
    return back(str(word), span);
  }

  // Are there functions in the loop that see what is new in each turn of it?
  caught(n) {
    const mine = new Set(), seen = (x) => {
      if (FUNCTION.test(x.type) || x.type === 'ClassExpression') return;
      if (x.type === 'ClassDeclaration') return;
      if (x.type === 'CatchClause' && x.param && x.param.type !== 'Identifier') for (const b of bound(x.param)) mine.add(key(b));
      nodes(x, (y) => { if (y.type) for (const b of scoped(y)) mine.add(key(b)); seen(y); });
    };
    seen(n);
    return mine.size > 0 && has(n, (x) => (FUNCTION.test(x.type) || /^Class/.test(x.type)) && has(x, (y) => y.type === 'Identifier' && !!y.ctxt && mine.has(key(y))));
  }
  loop(n, labels) {
    const { c } = this, labeled = (s) => labels.reduceRight((x, l) => node('LabeledStatement', { label: id(l), body: x }), s);
    const caught = this.caught(n), before = [], jump = { labels, loop: true }, each = n.type === 'ForOfStatement';
    let { body } = n, head = n.type === 'ForInStatement' || each ? n.left : null;
    const made = { ...n };
    let iterator, step;
    if (head) {
      const right = this.e(n.right);
      if (each) {
        iterator = this.fresh('iterator'); step = this.fresh('step');
        before.push(vars([[iterator, call(this.help('__each'), right)], [step]]));
        head = { ...head, from: member(id(step), 'value') };
      } else {
        const v = head.type === 'VariableDeclaration' ? head.declarations[0] : null;
        made.right = right;
        if (v && v.id.type === 'Identifier' && !(caught && head.kind !== 'var') && !(c.kind === 'loop' && head.kind === 'var')) { made.left = vars([[{ ...v.id, value: this.name(v.id) }]], head.span); head = null; }
        else if (!v && head.type === 'Identifier' && !this.consts.has(key(head))) { made.left = { ...head, value: this.name(head) }; head = null; }
        else { const k = this.fresh('key'); made.left = vars([[k]]); head = { ...head, from: id(k) }; }
      }
    }
    // the head's name gets its value at the start of the body
    const first = () => {
      if (!head) return [];
      const { from, ...h } = head;
      if (h.type !== 'VariableDeclaration') return [does(this.assign(h, from))];
      const d = this.declared(h.declarations[0].id, from, h.span);
      if (this.c.kind !== 'loop' || h.kind !== 'var') return [d];
      this.hoist(d.declarations.map((x) => x.id.value));
      return d.declarations.map((x) => does(set(x.id, x.init)));
    };
    if (n.type === 'ForStatement') {
      if (n.init) {
        const init = n.init.type === 'VariableDeclaration' ? this.variables(n.init, true) : this.e(n.init);
        made.init = init;
      }
      made.test = n.test && this.e(n.test);
    } else if (n.type === 'WhileStatement') made.test = this.e(n.test);
    const stmts = () => body.type === 'BlockStatement' ? (this.c.depth++, body = this.list(body.stmts), this.c.depth--, body) : body.type === 'EmptyStatement' ? [] : [].concat(this.s(body));
    if (!caught) {
      c.jumps.push(jump);
      c.depth++;
      made.body = block([...first(), ...stmts()], n.body.span);
      c.depth--;
      c.jumps.pop();
    } else {
      const params = n.type === 'ForStatement' && n.init && n.init.type === 'VariableDeclaration' && n.init.kind !== 'var' ? n.init.declarations.flatMap((v) => bound(v.id)) : [];
      const changed = params.filter((p) => has(n.body, (x) => (x.type === 'AssignmentExpression' && bound(bare(x.left)).some((b) => key(b) === key(p))) || (x.type === 'UpdateExpression' && bare(x.argument).type === 'Identifier' && key(bare(x.argument)) === key(p))));
      const outs = changed.map((p) => [this.fresh('out'), this.name(p)]), name = this.fresh('loop'), generator = yields(n.body);
      const inner = this.c = new Context('loop', c, { labels, exits: new Set(), outs, generator });
      inner.depth = 1;
      const all = [...first(), ...stmts(), ...outs.map(([to, from]) => does(set(id(to), id(from))))], pre = this.start(inner);
      this.c = c;
      const f = func(null, params.map((p) => this.name(p)), generator ? all : [...pre, ...all], generator);
      if (generator) f.pre = pre;
      before.push(vars([[name, f], ...outs.map(([to]) => [to])]));
      const run = call(name, ...params.map((p) => id(this.name(p)))), value = generator ? node('YieldExpression', { argument: run, delegate: true }) : run, given = outs.map(([to, from]) => does(set(id(from), id(to))));
      if (!inner.exits.size) made.body = block([does(value), ...given], n.body.span);
      else {
        const r = this.fresh('ret'), tests = [];
        c.jumps.push(jump);
        for (const x of inner.exits) {
          if (x === 'return') tests.push(when(binary(node('UnaryExpression', { operator: 'typeof', argument: id(r) }), '===', str('object')), this.back(member(id(r), 'v'))));
          else { const [word, label] = x.split('|'); tests.push(when(binary(id(r), '===', str(x)), this.jump(word === 'break', label || null, NOWHERE))); }
        }
        c.jumps.pop();
        made.body = block([vars([[r, value]]), ...tests, ...given], n.body.span);
      }
    }
    if (n.type === 'ForStatement') made.update = n.update && this.e(n.update);
    else if (n.type === 'DoWhileStatement') made.test = this.e(n.test);
    if (!each) return [...before, labeled(made)];
    const error = this.fresh('error'), on = (name, ...args) => call(member(id(iterator), name), ...args);
    const loop = { type: 'ForStatement', span: n.span, init: on('s'), test: node('UnaryExpression', { operator: '!', argument: member(node('ParenthesisExpression', { expression: set(id(step), on('n')) }), 'done') }), update: null, body: made.body };
    return [...before, node('TryStatement', { block: block([labeled(loop)]), handler: node('CatchClause', { param: id(error), body: block([does(on('e', id(error)))]) }), finalizer: block([does(on('f'))]) })];
  }

  // ---- expressions
  assign(left, value) {
    const to = bare(left);
    switch (to.type) {
      case 'Identifier': return this.consts.has(key(to)) ? seq(value, call(this.help('__const'), str(to.value))) : set({ ...to, value: this.name(to) }, value);
      case 'SuperPropExpression': return call(this.help('__set'), this.c.owner.home(), this.key(to.property), value, this.self());
      case 'ObjectPattern': case 'ArrayPattern': {
        const all = [], v = this.temp('value');
        this.spread(to, { ...id(v), kept: true }, (x, y, own) => { if (own) this.c.temps.push(x.value); all.push(own ? set(x, y) : this.assign(x, y)); }, null);
        return seq(set(id(v), value), ...all, id(v));
      }
      default: return set(this.e(to), value);
    }
  }
  // arguments, some of them spread, as one array
  array(items) {
    const parts = [];
    let run = null;
    for (const x of items) {
      if (x && x.spread) { parts.push(call(this.help('__spread'), this.e(x.expression))); run = null; continue; }
      if (!run) { run = []; parts.push(run); }
      run.push(x && this.e(x.expression));
    }
    const made = parts.map((p) => Array.isArray(p) ? list(p) : p);
    return !made.length ? list([]) : made.length === 1 ? made[0] : call(member(made[0], 'concat'), ...made.slice(1));
  }
  e(n, hint) {
    switch (n.type) {
      case 'Identifier': return !n.ctxt ? n : n.ctxt === 1 && n.value === 'arguments' ? this.args() : this.names.has(key(n)) ? { ...n, value: this.name(n) } : n;
      case 'ThisExpression': return this.self();
      case 'MetaProperty': return n.kind === 'new.target' ? this.target() : n;
      case 'ParenthesisExpression': { const e = this.e(n.expression, hint); return { ...n, expression: e }; }
      case 'StringLiteral': return typeof n.raw === 'string' && /\\u\{|[\u2028\u2029]/.test(n.raw) ? { type: n.type, span: n.span, value: n.value } : n;
      case 'RegExpLiteral': return this.regexp(n);
      case 'ArrowFunctionExpression': return { ...node('FunctionExpression', { identifier: null }), ...this.function(n, 'arrow'), span: n.span };
      case 'FunctionExpression': {
        const name = n.identifier ? this.name(n.identifier) : has(n.body, (x) => x.type === 'MetaProperty' && x.kind === 'new.target', (x) => x.type === 'ArrowFunctionExpression' || !FUNCTION.test(x.type)) ? this.fresh(hint || 'target') : null;
        return { ...n, identifier: name ? { ...(n.identifier || id(name)), value: name } : null, ...this.function(n, 'function', { named: name }) };
      }
      case 'ClassExpression': return this.klass(n, hint);
      case 'TemplateLiteral': {
        const [first, ...rest] = n.quasis, args = [];
        n.expressions.forEach((x, i) => { args.push(this.e(x)); if (rest[i].cooked) args.push(str(rest[i].cooked)); });
        return args.length ? { ...call(member(str(first.cooked), 'concat'), ...args), span: n.span } : { ...str(first.cooked), span: n.span };
      }
      case 'TaggedTemplateExpression': {
        const t = this.fresh('template'), q = n.template.quasis;
        this.templates.push(t);
        const strings = binary(id(t), '||', node('ParenthesisExpression', { expression: set(id(t), call(this.help('__template'), list(q.map((x) => x.cooked === null || x.cooked === undefined || /(?<!\\)(?:\\\\)*\\[89]/.test(x.raw) ? VOID : str(x.cooked))), list(q.map((x) => str(x.raw))))) }));
        return this.e({ type: 'CallExpression', span: n.span, ctxt: 0, callee: n.tag, arguments: [{ spread: null, expression: strings }, ...n.template.expressions.map((expression) => ({ spread: null, expression }))], typeArguments: null });
      }
      case 'ArrayExpression': return n.elements.some((x) => x && x.spread) ? { ...this.array(n.elements), span: n.span } : { ...n, elements: n.elements.map((x) => x && { ...x, expression: this.e(x.expression) }) };
      case 'ObjectExpression': return this.object(n);
      case 'SuperPropExpression': return { ...this.super(this.key(n.property)), span: n.span };
      case 'CallExpression': return { ...this.call(n), span: n.span };
      case 'NewExpression':
        if (!(n.arguments || []).some((x) => x.spread)) return { ...n, callee: this.e(n.callee), arguments: n.arguments && n.arguments.map((x) => ({ ...x, expression: this.e(x.expression) })) };
        return { ...call(this.help('__new'), this.e(n.callee), this.array(n.arguments)), span: n.span };
      case 'AssignmentExpression': {
        const to = bare(n.left);
        if (n.operator === '=') return { ...this.assign(to, this.e(n.right, to.type === 'Identifier' ? to.value : undefined)), span: n.span };
        const operator = n.operator.slice(0, -1);
        if (to.type === 'Identifier' && this.consts.has(key(to))) return seq(binary(this.e(to), operator, this.e(n.right)), call(this.help('__const'), str(to.value)));
        if (to.type !== 'SuperPropExpression') return { ...n, left: this.e(to), right: this.e(n.right) };
        const k = this.temp('key');
        return seq(set(id(k), this.key(to.property)), call(this.help('__set'), this.c.owner.home(), id(k), binary(this.super(id(k)), operator, this.e(n.right)), this.self()));
      }
      case 'UpdateExpression': {
        const to = bare(n.argument);
        if (to.type === 'Identifier' && this.consts.has(key(to))) return call(this.help('__const'), str(to.value));
        if (to.type !== 'SuperPropExpression') return { ...n, argument: this.e(to) };
        const k = this.temp('key'), v = this.temp('value');
        return seq(set(id(k), this.key(to.property)), set(id(v), node('UnaryExpression', { operator: '+', argument: this.super(id(k)) })), call(this.help('__set'), this.c.owner.home(), id(k), binary(id(v), n.operator[0], num(1)), this.self()), n.prefix ? binary(id(v), n.operator[0], num(1)) : id(v));
      }
      default: return this.any(n);
    }
  }
  call(n) {
    const c = n.callee, rest = n.arguments.some((x) => x.spread), args = () => n.arguments.map((x) => ({ ...x, expression: this.e(x.expression) }));
    if (c.type === 'Super') {
      const { owner } = this.c, given = n.arguments.length === 1 && rest && bare(n.arguments[0].expression).value === 'arguments' && bare(n.arguments[0].expression).ctxt === 1 ? this.args() : this.array(n.arguments);
      return node('ParenthesisExpression', { expression: set(id(owner.derived), call(this.help('__super'), this.raw(), id(owner.cls), given)) });
    }
    if (c.type === 'Import') return { ...n, arguments: args() };
    if (bare(c).type === 'SuperPropExpression') return rest ? call(member(this.e(bare(c)), 'apply'), this.self(), this.array(n.arguments)) : { ...n, callee: member(this.e(bare(c)), 'call'), arguments: [{ spread: null, expression: this.self() }, ...args()] };
    if (!rest) return { ...n, callee: this.e(c), arguments: args() };
    const f = bare(c);
    if (f.type !== 'MemberExpression') return call(member(this.e(c), 'apply'), VOID, this.array(n.arguments));
    const o = this.e(f.object), plain = o.type === 'Identifier' || o.type === 'ThisExpression', t = plain ? null : this.temp('object');
    const got = { ...f, object: plain ? o : node('ParenthesisExpression', { expression: set(id(t), o) }), property: f.property.type === 'Computed' ? { ...f.property, expression: this.e(f.property.expression) } : f.property };
    return call(member(got, 'apply'), plain ? o : id(t), this.array(n.arguments));
  }
  object(n) {
    const uses = n.properties.some((p) => /^(Method|Getter|Setter)Property$/.test(p.type) && has({ all: [...(p.function || p).params, (p.function || p).body] }, (x) => x.type === 'SuperPropExpression', (x) => !/^(Method|Getter|Setter)Property$|^Class/.test(x.type)));
    if (uses && (this.c.jumps.some((j) => j.loop) || this.c.kind === 'loop') && !yields(n)) {      // (each time round has an object of its own)
      const outer = this.c, c = this.c = new Context('arrow', outer, {}), stmts = [back(this.object(n))];
      stmts.unshift(...this.start(c));
      this.c = outer;
      return call(func(null, [], stmts));
    }
    let t = uses ? this.temp('object') : null;
    const home = () => id(t), after = [], properties = [], known = new Map();
    const own = (name) => name === '__proto__';
    for (const p of n.properties) {
      const k = p.key, short = p.type === 'Identifier', method = p.type === 'MethodProperty', computed = !short && k.type === 'Computed';
      const said = short ? p.value : computed ? null : String(k.value), accessor = p.type === 'GetterProperty' ? 1 : p.type === 'SetterProperty' ? 2 : 3, twice = said !== null && ((known.get(said) || 0) & accessor) > 0;
      if (said !== null) known.set(said, known.get(said) | accessor);
      const late = after.length > 0 || twice || computed || (short && own(p.value)) || (method && own(k.value));
      if (late && !t) t = this.temp('object');
      const name = () => short ? str(p.value) : computed ? this.e(k.expression) : k.type === 'Identifier' ? str(k.value) : this.e(k), as = short ? node('Identifier', { value: p.value, span: p.span }) : computed ? k : k.type === 'StringLiteral' ? this.e(k) : k;
      if (p.type === 'GetterProperty' || p.type === 'SetterProperty') {
        const kk = late ? name() : null, f = this.function(p.function, 'function', { home });
        if (p.type === 'SetterProperty' && !f.params.length) f.params.push(node('Parameter', { decorators: [], pat: id(this.fresh('value')) }));
        if (!late) properties.push({ ...p, function: { ...p.function, ...f } }); else after.push(call(this.help('__accessor'), id(t), kk, str(p.type === 'GetterProperty' ? 'get' : 'set'), node('FunctionExpression', { identifier: null, ...f })));
        continue;
      }
      const kk = late ? name() : null;
      const value = short ? this.e(p) : method ? { ...node('FunctionExpression', { identifier: null }), ...this.function(p, 'function', { home }), span: p.span } : this.e(p.value, k.type === 'Identifier' ? k.value : undefined);
      const unnamed = late && (method || /^(FunctionExpression|ArrowFunctionExpression|ClassExpression)$/.test(bare(p.value).type) && !bare(p.value).identifier);
      if (late && !(own(k && k.value) && p.type === 'KeyValueProperty')) after.push(call(this.help('__define'), id(t), kk, value, ...(unnamed ? [node('BooleanLiteral', { value: true })] : [])));
      else properties.push({ type: 'KeyValueProperty', span: p.span, key: as, value });
    }
    const made = { ...n, properties };
    return t ? node('ParenthesisExpression', { expression: seq(set(id(t), made), ...after, id(t)) }) : made;
  }
  // What an old engine can't read is made while the program runs; named groups become numbers.
  regexp(n) {
    const plain = !/\(\?</.test(n.pattern);
    if (plain && !/[^gim]/.test(n.flags)) return n;
    const names = {}, numbered = [];
    let count = 0, inClass = false, out = '';
    if (!plain) for (let i = 0, p = n.pattern; i < p.length; i++) {
      const c = p[i];
      if (c === '\\') { const m = /^\\k<([^>]+)>/.exec(p.slice(i)); if (m) numbered.push([out.length, m[1]]); else out += c + p[i + 1]; i += m ? m[0].length - 1 : 1; continue; }
      if (c === '[') inClass = true; else if (c === ']') inClass = false;
      out += c;
      if (c !== '(' || inClass || (p[i + 1] === '?' && !/^\?<[^=!]/.test(p.slice(i + 1, i + 4)))) continue;
      count++;
      if (p[i + 1] === '?') { const end = p.indexOf('>', i), name = p.slice(i + 3, end); (names[name] ??= []).push(count); i = end; }
    }
    if (!Object.keys(names).length) return { ...node('NewExpression', { ctxt: 0, callee: id('RegExp'), arguments: [written(n.pattern), str(n.flags)].map((expression) => ({ spread: null, expression })), typeArguments: null }), span: n.span };
    for (const [at, name] of numbered.reverse()) out = out.slice(0, at) + (names[name] || []).map((k) => `(?:\\${k})`).join('') + out.slice(at);
    return { ...call(this.help('__regexp'), written(out), str(n.flags), node('ObjectExpression', { properties: Object.entries(names).map(([k, v]) => node('KeyValueProperty', { key: str(k), value: list(v.map(num)) })) }), written(n.pattern)), span: n.span };
  }
  // what is the same in ES5, with its parts in ES5
  any(n) {
    const out = { ...n };
    for (const k in n) {
      const v = n[k];
      if (k === 'span' || v === null || typeof v !== 'object') continue;
      out[k] = Array.isArray(v) ? v.map((x) => x && x.type ? this.part(x) : x && typeof x === 'object' ? this.any(x) : x) : v.type ? this.part(v) : this.any(v);
    }
    return out;
  }
  part(x) { return /Statement$|Declaration$/.test(x.type) ? this.one(x) : x.type === 'Computed' ? { ...x, expression: this.e(x.expression) } : this.e(x); }
}
function directives(body) { const all = []; for (const s of body) { if (s.type !== 'ExpressionStatement' || s.expression.type !== 'StringLiteral') break; all.push(s.expression.value); } return all; }

// src: the ES2015 of a module or a script; mappings: from there to its source, or null
function es5(src, mappings, { jsx, module }) {
  const lower = new Lower(parse(src, { syntax: 'ecmascript', jsx, decorators: true }, module)), tree = lower.generators ? generators(lower.tree, (s) => lower.fresh(s), (name) => lower.help(name)) : lower.tree;
  const wanted = new Set(), want = (h) => { for (const x of NEEDS[h] || []) want(x); wanted.add(h); };
  for (const h of lower.helpers) want(h);
  const said = directives(tree.body).length, first = tree.body.slice(0, said).map((s) => JSON.stringify(s.expression.value) + ';\n').join(''), bang = tree.interpreter ? `#!${tree.interpreter}\n` : '';
  const top = bang + first + [...wanted].map((h) => HELPERS[h] + '\n').join('');
  const made = print({ ...tree, interpreter: null, body: tree.body.slice(said) }, mappings === null ? undefined : src);
  const { through } = require('./print.cjs');
  return { code: top + made.code, mappings: mappings === null ? null : ';'.repeat(top.split('\n').length - 1) + through(made.mappings, mappings) };
}
module.exports = { es5 };
