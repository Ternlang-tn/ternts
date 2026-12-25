'use strict';
// Generator functions as ES5: a function that returns an object, whose next() runs a switch from where it stopped. The
// helper that keeps the state is TypeScript's `__generator`, so what is returned here are its instructions:
// [2, value] return, [3, label] go to, [4, value] yield, [5, iterator] yield*, [7] the end of a finally.

const GENERATOR = `var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};`;

const NOWHERE = { start: 0, end: 0 };
const node = (type, more) => ({ type, span: NOWHERE, ...more });
const id = (value) => node('Identifier', { ctxt: 0, value, optional: false });
const num = (value) => node('NumericLiteral', { value });
const list = (elements) => node('ArrayExpression', { elements: elements.map((expression) => expression && { spread: null, expression }) });
const VOID = node('UnaryExpression', { operator: 'void', argument: num(0) });
const call = (callee, args) => node('CallExpression', { ctxt: 0, callee, arguments: args.map((expression) => ({ spread: null, expression })), typeArguments: null });
const member = (object, name) => node('MemberExpression', { object, property: typeof name === 'string' ? node('Identifier', { value: name }) : node('Computed', { expression: name }) });
const set = (left, right) => node('AssignmentExpression', { operator: '=', left, right });
const not = (argument) => node('UnaryExpression', { operator: '!', argument: node('ParenthesisExpression', { expression: argument }) });
const does = (expression, span = NOWHERE) => ({ type: 'ExpressionStatement', span, expression });
const vars = (names) => node('VariableDeclaration', { ctxt: 0, kind: 'var', declare: false, declarations: names.map((n) => node('VariableDeclarator', { id: id(n), init: null, definite: false })) });
const block = (stmts) => node('BlockStatement', { ctxt: 0, stmts });

const FUNCTION = /^(FunctionExpression|FunctionDeclaration)$/;
const LOOP = /^(For|ForIn|While|DoWhile)Statement$/;
const children = (n, see) => { for (const k in n) { const v = n[k]; if (k === 'span' || v === null || typeof v !== 'object') continue; if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object') see(x); } else see(v); } };
const inner = (x) => FUNCTION.test(x.type) || x.type === 'GetterProperty' || x.type === 'SetterProperty';
// (asked again and again of the same nodes)
const known = new WeakMap();
function yields(n) {
  if (!n) return false;
  if (n.type === 'YieldExpression') return true;
  if (n.type && inner(n)) return false;
  let r = known.get(n);
  if (r === undefined) { r = false; children(n, (x) => { r = r || yields(x); }); known.set(n, r); }
  return r;
}
const bare = (e) => { while (e.type === 'ParenthesisExpression') e = e.expression; return e; };
const fixed = (e) => /Literal$/.test(e.type) && e.type !== 'RegExpLiteral' && e.type !== 'TemplateLiteral' || e.type === 'ThisExpression' || FUNCTION.test(e.type) || (e.type === 'UnaryExpression' && e.operator === 'void' && fixed(e.argument));

class Machine {
  constructor(fresh, use) { this.fresh = fresh; this.use = use; this.state = fresh('state'); this.out = []; this.hoisted = []; this.first = []; this.targets = []; }
  temp(name) { const s = this.fresh(name); this.hoisted.push(s); return s; }
  hoist(name) { if (!this.hoisted.includes(name)) this.hoisted.push(name); }
  of(name, ...args) { const f = member(id(this.state), name); return args ? call(f, args) : f; }

  label() { return { type: 'NumericLiteral', span: NOWHERE, value: 0 }; }        // (its number comes at the end)
  at(l) { this.out.push({ mark: l }); }
  add(s) { this.out.push(s); }
  does(e, span) { this.add(does(e, span)); }
  go(l, span = NOWHERE) { return { type: 'ReturnStatement', span, argument: list([num(3), l]) }; }
  unless(test, l) { this.add(node('IfStatement', { test: not(test), consequent: this.go(l), alternate: null })); }
  stop(kind, value, span) { const next = this.label(); this.add({ type: 'ReturnStatement', span, argument: list(value ? [num(kind), value] : [num(kind)]) }); this.at(next); return this.of('sent'); }

  // ---- expressions: what has a yield in it is worked out in steps
  keep(e, name = 'value') { if (fixed(e)) return e; const t = this.temp(name); this.does(set(id(t), e)); return id(t); }
  // in order: what comes before a yield is kept until after it
  many(all) {
    let last = -1;
    all.forEach((e, i) => { if (e && yields(e)) last = i; });
    return all.map((e, i) => { if (!e) return e; const r = this.e(e); return i < last ? this.keep(r) : r; });
  }
  e(n) {
    if (!yields(n)) return n;
    switch (n.type) {
      case 'YieldExpression': {
        const value = n.argument && this.e(n.argument);
        if (n.delegate) this.use('__each_of');
        return n.delegate ? this.stop(5, call(id('__each_of'), [value]), n.span) : this.stop(4, value || VOID, n.span);
      }
      case 'ParenthesisExpression': return { ...n, expression: this.e(n.expression) };
      case 'SequenceExpression': { const all = n.expressions; all.slice(0, -1).forEach((x) => this.does(this.e(x))); return this.e(all[all.length - 1]); }
      case 'ConditionalExpression': {
        const t = this.temp('value'), other = this.label(), end = this.label();
        this.unless(this.e(n.test), other);
        this.does(set(id(t), this.e(n.consequent)));
        this.add(this.go(end));
        this.at(other);
        this.does(set(id(t), this.e(n.alternate)));
        this.at(end);
        return id(t);
      }
      case 'BinaryExpression': {
        if (n.operator === '&&' || n.operator === '||') {
          if (!yields(n.right)) return { ...n, left: this.e(n.left) };
          const t = this.temp('value'), end = this.label();
          this.does(set(id(t), this.e(n.left)));
          this.unless(n.operator === '&&' ? id(t) : not(id(t)), end);
          this.does(set(id(t), this.e(n.right)));
          this.at(end);
          return id(t);
        }
        const [left, right] = this.many([n.left, n.right]);
        return { ...n, left, right };
      }
      case 'UnaryExpression': case 'UpdateExpression': return { ...n, argument: this.place(n.argument, false) };
      case 'AssignmentExpression': {
        const late = yields(n.right), left = this.place(n.left, late);
        if (n.operator !== '=' && late) { const was = this.keep(left); return { ...n, operator: '=', left, right: node('BinaryExpression', { operator: n.operator.slice(0, -1), left: was, right: this.e(n.right) }) }; }
        return { ...n, left, right: this.e(n.right) };
      }
      case 'MemberExpression': return this.place(n, false);
      case 'CallExpression': case 'NewExpression': {
        const given = (n.arguments || []).map((x) => x.expression), late = given.some(yields), f = bare(n.callee);
        const made = (callee, args) => ({ ...n, callee, arguments: args.map((expression) => ({ spread: null, expression })) });
        if (!late) return { ...n, callee: f.type === 'MemberExpression' ? this.place(f, false) : this.e(n.callee) };
        if (n.type === 'CallExpression' && f.type === 'MemberExpression') {
          const m = this.place(f, true, true), was = this.keep(m, 'method');
          return made(member(was, 'call'), [m.object, ...this.many(given)]);
        }
        const [callee, ...args] = this.many([n.callee, ...given]);
        return made(callee, args);
      }
      case 'ArrayExpression': { const all = this.many(n.elements.map((x) => x && x.expression)); return { ...n, elements: all.map((expression) => expression && { spread: null, expression }) }; }
      case 'ObjectExpression': { const all = this.many(n.properties.map((p) => p.type === 'KeyValueProperty' ? p.value : null)); return { ...n, properties: n.properties.map((p, i) => all[i] ? { ...p, value: all[i] } : p) }; }
      default: throw new SyntaxError(`yield in ${n.type} for ES5`);
    }
  }
  // what is read, called or assigned to; late: is there a yield after it, so that its parts must be kept?
  place(n, late, whole) {
    const to = bare(n);
    if (to.type !== 'MemberExpression') return to.type === 'Identifier' ? to : this.e(to);
    const computed = to.property.type === 'Computed', parts = [to.object, computed ? to.property.expression : null];
    let [object, property] = this.many(parts);
    if (late) { object = this.keep(object, 'object'); if (property && !whole) property = this.keep(property, 'key'); }
    return { ...to, object, property: computed ? { ...to.property, expression: property } : to.property };
  }

  // ---- statements
  all(stmts) { for (const s of stmts) this.s(s); }
  // d as assignments, its names being declared outside
  assigned(d) {
    const out = [];
    for (const v of d.declarations) { this.hoist(v.id.value); if (v.init) out.push({ ...set({ ...v.id }, v.init), span: v.span }); }
    return out;
  }
  s(n, labels = []) {
    if (n.type === 'FunctionDeclaration') { this.first.push(n); return; }
    if (!yields(n)) { const s = this.plain(n); if (s) this.add(s); return; }
    switch (n.type) {
      case 'BlockStatement': return this.all(n.stmts);
      case 'ExpressionStatement': return this.does(this.e(n.expression), n.span);
      case 'VariableDeclaration': for (const x of this.assigned(n)) this.does(this.e(x), n.span); return;
      case 'ReturnStatement': return this.add({ ...n, argument: list([num(2), this.e(n.argument)]) });
      case 'ThrowStatement': return this.add({ ...n, argument: this.e(n.argument) });
      case 'IfStatement': {
        const other = this.label(), end = this.label();
        this.unless(this.e(n.test), n.alternate ? other : end);
        this.s(n.consequent);
        if (n.alternate) { this.add(this.go(end)); this.at(other); this.s(n.alternate); }
        return this.at(end);
      }
      case 'LabeledStatement': {
        const all = [...labels, n.label.value];
        if (LOOP.test(n.body.type) || n.body.type === 'LabeledStatement') return this.s(n.body, all);
        const end = this.label();
        this.targets.push({ labels: all, end });
        this.s(n.body);
        this.targets.pop();
        return this.at(end);
      }
      case 'WhileStatement': case 'DoWhileStatement': case 'ForStatement': {
        const test = this.label(), next = this.label(), body = this.label(), end = this.label(), late = n.type === 'DoWhileStatement', loop = n.type === 'ForStatement';
        if (loop && n.init) { if (n.init.type === 'VariableDeclaration') for (const x of this.assigned(n.init)) this.does(this.e(x)); else this.does(this.e(n.init)); }
        this.at(late ? body : test);
        if (!late && n.test) this.unless(this.e(n.test), end);
        this.targets.push({ labels, end, next: late || loop ? next : test, loop: true });
        this.s(n.body);
        this.targets.pop();
        if (late || loop) this.at(next);
        if (late) { const t = this.e(n.test); this.add(node('IfStatement', { test: t, consequent: this.go(body), alternate: null })); }
        else { if (n.update) this.does(this.e(n.update)); this.add(this.go(test)); }
        return this.at(end);
      }
      case 'ForInStatement': {
        const names = this.temp('names'), k = this.temp('key'), i = this.temp('i'), o = this.temp('object');
        const test = this.label(), next = this.label(), end = this.label();
        this.does(set(id(o), this.e(n.right)));
        this.does(set(id(names), list([])));
        this.add(node('ForInStatement', { left: id(k), right: id(o), body: does(call(member(id(names), 'push'), [id(k)])) }));
        this.does(set(id(i), num(0)));
        this.at(test);
        this.unless(node('BinaryExpression', { operator: '<', left: id(i), right: member(id(names), 'length') }), end);
        this.does(set(id(k), member(id(names), id(i))));
        this.unless(node('BinaryExpression', { operator: 'in', left: id(k), right: call(id('Object'), [id(o)]) }), next);
        let to = n.left;
        if (to.type === 'VariableDeclaration') { [to] = to.declarations.map((v) => v.id); this.hoist(to.value); }
        this.does(set(this.place(to, false), id(k)));
        this.targets.push({ labels, end, next, loop: true });
        this.s(n.body);
        this.targets.pop();
        this.at(next);
        this.does(node('UpdateExpression', { operator: '++', prefix: false, argument: id(i) }));
        this.add(this.go(test));
        return this.at(end);
      }
      case 'SwitchStatement': {
        const value = this.keep(this.e(n.discriminant)), end = this.label(), marks = n.cases.map(() => this.label());
        n.cases.forEach((c, i) => { if (c.test) this.add(node('IfStatement', { test: node('BinaryExpression', { operator: '===', left: value, right: this.e(c.test) }), consequent: this.go(marks[i]), alternate: null })); });
        const other = n.cases.findIndex((c) => !c.test);
        this.add(this.go(other < 0 ? end : marks[other]));
        this.targets.push({ labels, end, swap: true });
        n.cases.forEach((c, i) => { this.at(marks[i]); this.all(c.consequent); });
        this.targets.pop();
        return this.at(end);
      }
      case 'TryStatement': {
        const start = this.label(), caught = n.handler && this.label(), final = n.finalizer && this.label(), end = this.label();
        this.at(start);
        this.does(call(member(member(id(this.state), 'trys'), 'push'), [list([start, caught, final, end])]));
        this.all(n.block.stmts);
        this.add(this.go(end));
        if (caught) {
          this.at(caught);
          const { param, body } = n.handler, t = this.temp(param.value);
          this.does(set(id(t), this.of('sent')));
          const named = (x) => { if (x.type === 'Identifier' && x.value === param.value && x.ctxt === param.ctxt) return { ...x, value: t }; if (x.type && inner(x) && x.type !== 'GetterProperty' && x.type !== 'SetterProperty' && (x.params || []).some((p) => p.pat && p.pat.value === param.value)) return x; const o = Array.isArray(x) ? [] : {}; for (const k in x) o[k] = k !== 'span' && x[k] && typeof x[k] === 'object' ? named(x[k]) : x[k]; return o; };
          this.all(body.stmts.map(named));
          this.add(this.go(end));
        }
        if (final) { this.at(final); this.all(n.finalizer.stmts); this.add(node('ReturnStatement', { argument: list([num(7)]) })); }
        return this.at(end);
      }
      default: throw new SyntaxError(`yield in ${n.type} for ES5`);
    }
  }
  // A statement without a yield: only its vars, and what leaves it for a place outside, change.
  plain(n) {
    const go = (s, jumps) => {
      switch (s.type) {
        case 'VariableDeclaration': { const all = this.assigned(s); return all.length ? does(all.length > 1 ? node('SequenceExpression', { expressions: all }) : all[0], s.span) : null; }
        case 'FunctionDeclaration': this.first.push(s); return null;
        case 'ReturnStatement': return { ...s, argument: list(s.argument ? [num(2), s.argument] : [num(2)]) };
        case 'BreakStatement': case 'ContinueStatement': {
          const leave = s.type === 'BreakStatement', l = s.label && s.label.value, mine = (j) => l ? j.labels.includes(l) : j.loop || (leave && j.swap);
          if (jumps.some(mine)) return s;
          for (let i = this.targets.length - 1; i >= 0; i--) if (mine(this.targets[i])) return this.go(leave ? this.targets[i].end : this.targets[i].next, s.span);
          return s;
        }
        case 'BlockStatement': return { ...s, stmts: some(s.stmts, jumps) };
        case 'IfStatement': return { ...s, consequent: go(s.consequent, jumps) || block([]), alternate: s.alternate && (go(s.alternate, jumps) || block([])) };
        case 'LabeledStatement': {
          const labels = [s.label.value];
          let b = s.body;
          for (; b.type === 'LabeledStatement'; b = b.body) labels.push(b.label.value);
          const body = go(b, [...jumps, { labels }]) || block([]);
          return labels.reduceRight((x, l) => node('LabeledStatement', { label: id(l), body: x }), body);
        }
        case 'WhileStatement': case 'DoWhileStatement': case 'ForStatement': case 'ForInStatement': {
          const made = { ...s, body: go(s.body, [...jumps, { labels: [], loop: true }]) || block([]) };
          if (s.init && s.init.type === 'VariableDeclaration') { const all = this.assigned(s.init); made.init = all.length > 1 ? node('SequenceExpression', { expressions: all }) : all[0] || null; }
          if (s.left && s.left.type === 'VariableDeclaration') { const to = s.left.declarations[0].id; this.hoist(to.value); made.left = to; }
          return made;
        }
        case 'SwitchStatement': return { ...s, cases: s.cases.map((c) => ({ ...c, consequent: some(c.consequent, [...jumps, { labels: [], swap: true }]) })) };
        case 'TryStatement': return { ...s, block: { ...s.block, stmts: some(s.block.stmts, jumps) }, handler: s.handler && { ...s.handler, body: { ...s.handler.body, stmts: some(s.handler.body.stmts, jumps) } }, finalizer: s.finalizer && { ...s.finalizer, stmts: some(s.finalizer.stmts, jumps) } };
        default: return s;
      }
    };
    const some = (all, jumps) => all.map((s) => go(s, jumps)).filter(Boolean);
    return go(n, []);
  }

  // the switch, or just its statements when nothing goes anywhere
  body() {
    const cases = [[]];
    let fresh = true;
    for (const x of this.out) {
      if (!x.mark) { cases[cases.length - 1].push(x); fresh = false; continue; }
      if (!fresh) { cases.push([]); fresh = true; }
      x.mark.value = cases.length - 1;
    }
    const end = cases[cases.length - 1];
    if (!end.length || !/^(Return|Throw)Statement$/.test(end[end.length - 1].type)) end.push(node('ReturnStatement', { argument: list([num(2)]) }));
    if (cases.length === 1) return cases[0];
    return [node('SwitchStatement', { discriminant: member(id(this.state), 'label'), cases: cases.map((stmts, i) => {
      const last = stmts[stmts.length - 1], over = i < cases.length - 1 && !(last && /^(Return|Throw)Statement$/.test(last.type));
      return node('SwitchCase', { test: num(i), consequent: over ? [...stmts, does(set(member(id(this.state), 'label'), num(i + 1)))] : stmts });
    }) })];
  }
}

// tree, its generator functions made functions
function generators(tree, fresh, use) {
  const go = (n) => {
    if (Array.isArray(n)) {
      let all = n;
      for (let i = 0; i < n.length; i++) { const x = n[i], w = x && typeof x === 'object' ? go(x) : x; if (w !== x) { if (all === n) all = n.slice(); all[i] = w; } }
      return all;
    }
    let out = n;
    for (const k in n) { const v = n[k]; if (k === 'span' || v === null || typeof v !== 'object') continue; const w = go(v); if (w !== v) { if (out === n) out = { ...n }; out[k] = w; } }
    if (!out.generator || !out.body || !out.body.stmts) return out;
    use('__generator');
    const m = new Machine(fresh, use), said = [];
    let { stmts } = out.body;
    while (stmts.length && stmts[0].type === 'ExpressionStatement' && stmts[0].expression.type === 'StringLiteral') { said.push(stmts[0]); stmts = stmts.slice(1); }
    m.all(stmts);
    const body = m.body(), run = node('FunctionExpression', { identifier: null, params: [node('Parameter', { decorators: [], pat: id(m.state) })], decorators: [], ctxt: 0, body: node('FunctionBody', { stmts: body }), generator: false, async: false, typeParameters: null, returnType: null });
    const made = [...said, ...(out.pre || []), ...(m.hoisted.length ? [vars(m.hoisted)] : []), ...m.first, node('ReturnStatement', { argument: call(id('__generator'), [node('ThisExpression'), run]) })];
    return { ...out, pre: undefined, generator: false, body: { ...out.body, stmts: made } };
  };
  return go(tree);
}
module.exports = { generators, GENERATOR };
