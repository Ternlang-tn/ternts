'use strict';
// The .d.ts of one file, from its own text alone: TypeScript's `isolatedDeclarations`. Only what is exported, and what that
// names, is looked at. What would need a type worked out is an error, with TypeScript's number.
const { parse } = require('./ast.cjs');
const { Edits } = require('./edits.cjs');
const { Printer } = require('./print.cjs');

const ERRORS = {
  9007: 'Function must have an explicit return type annotation with --isolatedDeclarations.',
  9008: 'Method must have an explicit return type annotation with --isolatedDeclarations.',
  9009: 'At least one accessor must have an explicit type annotation with --isolatedDeclarations.',
  9010: 'Variable must have an explicit type annotation with --isolatedDeclarations.',
  9011: 'Parameter must have an explicit type annotation with --isolatedDeclarations.',
  9012: 'Property must have an explicit type annotation with --isolatedDeclarations.',
  9013: "Expression type can't be inferred with --isolatedDeclarations.",
  9015: "Objects that contain spread assignments can't be inferred with --isolatedDeclarations.",
  9016: "Objects that contain shorthand properties can't be inferred with --isolatedDeclarations.",
  9017: 'Only const arrays can be inferred with --isolatedDeclarations.',
  9018: "Arrays with spread elements can't be inferred with --isolatedDeclarations.",
  9019: "Binding elements can't be exported directly with --isolatedDeclarations.",
  9020: 'Enum member initializers must be computable without references to external symbols with --isolatedDeclarations.',
  9021: "Extends clause can't contain an expression with --isolatedDeclarations.",
  9022: 'Inference from class expressions is not supported with --isolatedDeclarations.',
  9023: 'Assigning properties to functions without declaring them is not supported with --isolatedDeclarations. Add an explicit declaration for the properties assigned to this function.',
  9025: 'Declaration emit for this parameter requires implicitly adding undefined to its type. This is not supported with --isolatedDeclarations.',
  9037: "Default exports can't be inferred with --isolatedDeclarations.",
  9038: 'Computed property names on class or object literals cannot be inferred with --isolatedDeclarations.',
};
const NOWHERE = { start: 0, end: 0 };
const word = (kind) => ({ type: 'TsKeywordType', span: NOWHERE, kind });
const named = (value) => ({ type: 'Identifier', span: NOWHERE, ctxt: 0, value, optional: false });
const typed = (t) => ({ type: 'TsTypeAnnotation', span: NOWHERE, typeAnnotation: t });
const literal = (e) => ({ type: 'TsLiteralType', span: NOWHERE, literal: e });
const string = (value) => ({ type: 'StringLiteral', span: NOWHERE, value });
const bare = (e) => { while (e.type === 'ParenthesisExpression') e = e.expression; return e; };
const key = (id) => `${id.value}#${id.ctxt}`;
const entity = (e) => e.type === 'Identifier' || (e.type === 'MemberExpression' && e.property.type === 'Identifier' && entity(e.object));

// What a literal is, as the literal itself: 1, -1, 'a', `a`, true, 1n; or null
function plain(e) {
  switch (e.type) {
    case 'NumericLiteral': case 'BigIntLiteral': case 'StringLiteral': case 'BooleanLiteral': return e;
    case 'TemplateLiteral': return e.expressions.length ? null : string(e.quasis[0].cooked);
    case 'UnaryExpression': { const a = bare(e.argument); return (e.operator === '-' && (a.type === 'NumericLiteral' || a.type === 'BigIntLiteral')) ? { ...e, argument: a } : e.operator === '+' && a.type === 'NumericLiteral' ? a : null; }
    default: return null;
  }
}
const KIND = { NumericLiteral: 'number', BigIntLiteral: 'bigint', StringLiteral: 'string', BooleanLiteral: 'boolean' };
const wide = (p) => word(KIND[p.type === 'UnaryExpression' ? p.argument.type : p.type]);

// Is undefined in it already? null: that can't be seen here
function optional(t) {
  switch (t.type) {
    case 'TsKeywordType': return ['undefined', 'any', 'unknown'].includes(t.kind);
    case 'TsParenthesizedType': return optional(t.typeAnnotation);
    case 'TsUnionType': { const all = t.types.map(optional); return all.includes(true) || (all.includes(null) ? null : false); }
    case 'TsTypeReference': case 'TsIndexedAccessType': case 'TsConditionalType': case 'TsTypeQuery': case 'TsImportType': case 'TsIntersectionType': case 'TsThisType': return null;
    default: return false;
  }
}
const orUndefined = (t) => ({ type: 'TsUnionType', span: NOWHERE, types: [...(t.type === 'TsUnionType' ? t.types : [t]), word('undefined')] });

class Maker {
  constructor() { this.errors = []; this.enums = new Map(); }
  fail(code, n) { this.errors.push(Array.isArray(code) ? code : [code, n]); return word('any'); }

  // ---- the type of an expression; fixed: as after `as const`; code: the error when it can't be told, or [error, where]
  type(from, fixed, code) {
    const e = bare(from), p = plain(e);
    if (p) return fixed ? literal(p) : wide(p);
    switch (e.type) {
      case 'NullLiteral': return word('null');
      case 'Identifier': return e.value === 'undefined' && e.ctxt === 1 ? word('undefined') : this.fail(code, e);
      case 'TemplateLiteral': return fixed ? this.fail(code, e) : word('string');
      case 'TsConstAssertion': return this.type(e.expression, true, code);
      case 'TsAsExpression': case 'TsTypeAssertion': return e.typeAnnotation;
      case 'ArrowFunctionExpression': case 'FunctionExpression': return this.made(e);
      case 'ClassExpression': return this.fail(9022, e);
      case 'ArrayExpression': {
        if (!fixed) return this.fail(code === 9011 ? 9011 : 9017, e);
        const elemTypes = e.elements.map((x) => ({ type: 'TsTupleElement', span: NOWHERE, label: null, ty: !x ? word('undefined') : x.spread ? this.fail(9018, x) : this.type(x.expression, true, 9013) }));
        return { type: 'TsTypeOperator', span: NOWHERE, op: 'readonly', typeAnnotation: { type: 'TsTupleType', span: NOWHERE, elemTypes } };
      }
      case 'ObjectExpression': return this.object(e, fixed);
      default: return this.fail(code, e);
    }
  }
  // of what never changes, where a template with something in it has a type of its own
  once(e, fixed, code) { return fixed && bare(e).type === 'TemplateLiteral' ? this.fail(code, e) : this.type(e, false, code); }
  object(e, fixed) {
    const members = [], accessors = new Map();
    for (const p of e.properties) {
      if (p.type === 'SpreadElement') { this.fail(9015, p); continue; }
      if (p.type === 'Identifier') { this.fail(9016, p); continue; }
      const errors = this.errors.length, [k, computed] = this.key(p.key);
      if (this.errors.length > errors) continue;
      const member = (more) => members.push({ span: p.span, key: k, computed, readonly: false, optional: false, ...more });
      switch (p.type) {
        case 'KeyValueProperty': member({ type: 'TsPropertySignature', readonly: fixed, typeAnnotation: typed(this.type(p.value, fixed, 9013)) }); break;
        case 'MethodProperty':
          if (fixed) { member({ type: 'TsPropertySignature', readonly: true, typeAnnotation: typed(this.made(p, p.key)) }); break; }
          member({ type: 'TsMethodSignature', typeParams: p.typeParameters, params: this.signature(p), typeAnn: typed(this.returned(p, p.key)) });
          break;
        case 'GetterProperty': case 'SetterProperty': {
          const name = nameOf(p.key), was = accessors.get(name), get = p.type === 'GetterProperty';
          if (was) { was.readonly = false; break; }
          member({ type: 'TsPropertySignature', readonly: get, typeAnnotation: typed(this.accessor(e.properties.filter((x) => /^[GS]etterProperty$/.test(x.type) && nameOf(x.key) === name).map((x) => [x.type === 'GetterProperty', x.function]), p)) });
          accessors.set(name, members[members.length - 1]);
        }
      }
    }
    return { type: 'TsTypeLiteral', span: NOWHERE, members };
  }
  // of an accessor, from all of its [is it the getter?, function]
  accessor(all, n) {
    const get = all.find(([g]) => g), set = all.find(([g]) => !g);
    if (get && get[1].returnType) return get[1].returnType.typeAnnotation;
    if (set) { const p = set[1].params[0].pat, t = (p.type === 'AssignmentPattern' ? p.left : p).typeAnnotation; if (t) return t.typeAnnotation; }
    const value = get && returns(get[1]);
    return value ? this.type(value, false, 9009) : this.fail(9009, n);
  }
  // [a name as a type has it, is it in brackets?]
  key(k) {
    if (k.type !== 'Computed') return [k, false];
    const e = bare(k.expression);
    if (!plain(e) && !(entity(e) && e.type === 'MemberExpression' && e.object.type === 'Identifier' && e.object.value === 'Symbol' && e.object.ctxt === 1)) this.fail(9038, k);
    return [e, true];
  }

  // ---- functions
  // method: its name, if it's one
  returned(f, method) {
    if (f.returnType) return f.returnType.typeAnnotation;
    const e = f.async || f.generator ? null : returns(f);
    const error = method ? [9008, method] : [9007, f.identifier || f];
    return e ? this.type(e, false, error) : this.fail(error);
  }
  made(f, method) { return { type: 'TsFunctionType', span: NOWHERE, typeParams: f.typeParameters, params: this.signature(f), typeAnnotation: typed(this.returned(f, method)) }; }
  // the parameters where a type has them: `this` is one of them
  signature(f) { const all = this.params(f.params); return f.thisParam ? [{ ...named('this'), typeAnnotation: f.thisParam.typeAnnotation }, ...all] : all; }
  params(list) {
    let last = list.length;                        // (from here on a call may leave them out)
    while (last > 0) { const p = inside(list[last - 1]); if (p.type !== 'AssignmentPattern' && p.type !== 'RestElement' && !p.optional) break; last--; }
    return list.map((outer, i) => {
      const p = inside(outer), at = (x) => ({ ...x, span: outer.span });
      if (p.type === 'RestElement') return p.typeAnnotation ? at({ ...p, argument: names(p.argument) }) : (this.fail(9011, p), p);
      const has = p.type === 'AssignmentPattern', to = has ? p.left : p;
      let t = to.typeAnnotation ? to.typeAnnotation.typeAnnotation : has && to.type === 'Identifier' ? this.type(p.right, false, 9011) : this.fail(9011, p);
      const may = has ? i >= last : !!to.optional;
      if ((has && !may) || (outer.type === 'TsParameterProperty' && to.optional)) t = this.loose(t, outer);
      return at({ ...names(to), optional: may, typeAnnotation: typed(t) });
    });
  }
  loose(t, n) { const o = optional(t); if (o === null) this.fail(9025, n); return o === false ? orUndefined(t) : t; }

  func(f, method) { return { ...f, body: null, async: false, generator: false, decorators: [], params: this.params(f.params), returnType: typed(this.returned(f, method)) }; }

  // ---- classes
  klass(c, declare) {
    if (c.superClass && !entity(bare(c.superClass)) && c.superClass.type !== 'NullLiteral') this.fail(9021, c.superClass);
    const body = [], first = [], seen = new Set(), clean = { decorators: [], declare: false, definite: false, isOverride: false };
    let hidden = false;
    c.body.forEach((m, i) => {
      if (m.type === 'EmptyStatement' || m.type === 'StaticBlock') return;
      if (m.key && m.key.type === 'PrivateName') { hidden = true; return; }
      if (m.type === 'TsIndexSignature') { body.push(m); return; }
      const secret = m.accessibility === 'private';
      if (m.type === 'Constructor') {
        const more = c.body.some((x) => x.type === 'Constructor' && !x.body);
        const own = m.params.filter((p) => p.type === 'TsParameterProperty');
        if (m.body && own.length) {
          const errors = this.errors.length, all = this.params(m.params);
          m.params.forEach((p, k) => {
            if (p.type !== 'TsParameterProperty') return;
            const { optional: may, typeAnnotation: t } = all[k], has = p.param.type === 'AssignmentPattern', to = inside(p);
            const own = has ? to.left.typeAnnotation || typed(this.type(p.param.right, false, 9011)) : t;
            first.push({ type: 'ClassProperty', span: p.span, key: named((has ? to.left : to).value), value: null, ...clean, isStatic: false, isAbstract: false, accessibility: p.accessibility === 'public' ? null : p.accessibility, readonly: p.readonly, isOptional: !has && may, typeAnnotation: p.accessibility === 'private' ? null : own });
          });
          if (!more) this.errors.length = errors;   // (they come again below)
        }
        if (m.body && more) return;
        if (secret && seen.has('constructor()')) return;
        seen.add('constructor()');
        body.push({ ...m, accessibility: m.accessibility === 'public' ? null : m.accessibility, params: secret ? [] : this.params(m.params), body: null });
        return;
      }
      const [k, computed] = this.key(m.key), id = `${m.isStatic ? 'static ' : ''}${nameOf(m.key)}`, base = { ...m, ...clean, key: computed ? { ...m.key, expression: k } : m.key, accessibility: m.accessibility === 'public' ? null : m.accessibility };
      if (m.type === 'ClassMethod' && m.kind === 'method') {
        if (secret) {
          if (seen.has(id)) return;
          seen.add(id);
          body.push({ type: 'ClassProperty', span: m.span, key: base.key, value: null, typeAnnotation: null, ...clean, isStatic: m.isStatic, isAbstract: m.isAbstract, accessibility: 'private', readonly: false, isOptional: m.isOptional });
          return;
        }
        if (m.function.body && c.body.some((x, j) => j < i && x.type === 'ClassMethod' && x.kind === 'method' && !x.function.body && `${x.isStatic ? 'static ' : ''}${nameOf(x.key)}` === id)) return;
        body.push({ ...base, function: this.func(m.function, m.key) });
        return;
      }
      if (m.type === 'ClassMethod') {
        const get = m.kind === 'getter', f = m.function;
        const t = secret ? null : this.accessor(c.body.filter((x) => x.type === 'ClassMethod' && x.kind !== 'method' && `${x.isStatic ? 'static ' : ''}${nameOf(x.key)}` === id).map((x) => [x.kind === 'getter', x.function]), m);
        let params = [];
        if (!get) {
          const p = f.params[0].pat, to = p.type === 'AssignmentPattern' ? p.left : p;
          params = [secret ? named('value') : { ...names(to), typeAnnotation: to.typeAnnotation || typed(t) }];
        }
        body.push({ ...base, function: { ...f, decorators: [], body: null, params, returnType: get && t ? typed(t) : null } });
        return;
      }
      const value = !secret && m.readonly && !m.typeAnnotation && m.value ? plain(bare(m.value)) : null;
      body.push({ ...base, value, typeAnnotation: secret || value ? null : m.typeAnnotation || typed(m.value ? this.once(m.value, m.readonly, 9012) : this.fail(9012, m)) });
    });
    if (hidden) first.unshift({ type: 'PrivateProperty', span: NOWHERE, key: { type: 'PrivateName', span: NOWHERE, value: 'private' }, value: null, typeAnnotation: null, ...clean, isStatic: false });
    return { ...c, decorators: [], declare, superClass: c.superClass && bare(c.superClass), body: [...first, ...body] };
  }

  // ---- enums
  enumeration(d) {
    if (d.declare) return d;
    const values = new Map(), own = d.id.value;
    let next = 0;
    const value = (from) => {                      // undefined: can't be told; null: only when it runs
      const e = bare(from), p = plain(e);
      if (p && p.type !== 'UnaryExpression') return p.type === 'BooleanLiteral' || p.type === 'BigIntLiteral' ? undefined : p.value;
      const member = (n) => values.has(n) ? values.get(n) : undefined;
      switch (e.type) {
        case 'Identifier': return values.has(e.value) ? values.get(e.value) : e.ctxt === 1 && e.value === 'Infinity' ? Infinity : e.ctxt === 1 && e.value === 'NaN' ? NaN : undefined;
        case 'MemberExpression': return e.object.type === 'Identifier' && e.object.value === own ? member(e.property.type === 'Computed' ? plain(bare(e.property.expression))?.value : e.property.value) : undefined;
        case 'TemplateLiteral': { const all = e.expressions.map(value); return all.some((x) => x === undefined || x === null) ? undefined : e.quasis.map((q, i) => q.cooked + (i < all.length ? all[i] : '')).join(''); }
        case 'UnaryExpression': { const v = value(e.argument); return typeof v !== 'number' ? undefined : e.operator === '-' ? -v : e.operator === '+' ? v : e.operator === '~' ? ~v : undefined; }
        case 'BinaryExpression': {
          const a = value(e.left), b = value(e.right);
          if (a === undefined || b === undefined || a === null || b === null) return undefined;
          if (typeof a === 'number' && typeof b === 'number') switch (e.operator) {
            case '|': return a | b; case '&': return a & b; case '^': return a ^ b; case '<<': return a << b; case '>>': return a >> b; case '>>>': return a >>> b;
            case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b; case '%': return a % b; case '**': return a ** b;
          }
          return e.operator === '+' ? `${a}${b}` : undefined;
        }
        default: return undefined;
      }
    };
    const members = d.members.map((m) => {
      let v = m.init ? value(m.init) : next;
      if (m.init && v === undefined) { this.fail(9020, m); v = null; }
      values.set(m.id.value, v);
      next = typeof v === 'number' ? v + 1 : null;
      const init = v === null ? null : typeof v === 'string' ? string(v) : Number.isFinite(v) ? { type: 'NumericLiteral', span: NOWHERE, value: v } : v < 0 ? { type: 'UnaryExpression', span: NOWHERE, operator: '-', argument: named('Infinity') } : named(String(v));
      return { ...m, init };
    });
    return { ...d, members };
  }

  // ---- statements
  variables(d, declare) {
    const declarations = [];
    for (const v of d.declarations || d.decls) {
      if (v.id.type !== 'Identifier') { for (const id of bound(v.id)) this.fail(9019, id); continue; }
      const init = d.kind !== 'const' && d.kind !== undefined || v.id.typeAnnotation || !v.init ? null : plain(bare(v.init));
      declarations.push({ ...v, definite: false, init, id: init ? v.id : { ...v.id, typeAnnotation: v.id.typeAnnotation || typed(v.init ? this.once(v.init, d.kind === 'const', 9010) : this.fail(9010, v)) } });
    }
    return { type: 'VariableDeclaration', span: d.span, ctxt: 0, kind: d.type === 'UsingDeclaration' ? 'const' : d.kind, declare, declarations };
  }
  // declare: does it need the word?
  declaration(d, declare, ambient) {
    switch (d.type) {
      case 'VariableDeclaration': case 'UsingDeclaration': return this.variables(d, declare);
      case 'FunctionDeclaration': return { ...this.func(d), declare };
      case 'ClassDeclaration': return this.klass(d, declare);
      case 'TsEnumDeclaration': return { ...this.enumeration(ambient ? { ...d, declare: true } : d), declare };
      case 'TsModuleDeclaration': return { ...d, declare, body: d.body && this.space(d.body, ambient || d.declare) };
      case 'TsInterfaceDeclaration': case 'TsTypeAliasDeclaration': return { ...d, declare: false };
      default: return d;
    }
  }
  space(b, ambient) {
    if (b.type === 'TsNamespaceDeclaration') return { ...b, body: this.space(b.body, ambient) };
    if (ambient) {
      const list = b.body.filter((s) => s.type !== 'EmptyStatement'), all = list.every((s) => s.type === 'ExportDeclaration');
      return { ...b, body: list.map((s) => { const d = this.declaration(s.type === 'ExportDeclaration' ? s.declaration : s, false, true); return s.type === 'ExportDeclaration' && !all ? { ...s, declaration: d } : d; }) };
    }
    const { body, rest } = this.kept(b.body, false);
    // (without a word on it everything in there is exported)
    return { ...b, body: rest ? [...body, NOTHING] : body.map((s) => s.type === 'ExportDeclaration' ? s.declaration : s) };
  }

  // Of these statements the ones that show, as declarations; rest: is there one that isn't exported?
  kept(list, top) {
    const all = list.map((s) => ({ s, inner: s.type === 'ExportDeclaration' ? s.declaration : s, names: defined(s), out: null, used: null }));
    const by = new Map(), overloads = new Set(), wanted = new Set(), queue = [];
    for (const x of all) {
      for (const n of x.names) { if (!by.has(n)) by.set(n, []); by.get(n).push(x); }
      const f = x.inner.type === 'ExportDefaultDeclaration' ? x.inner.decl : x.inner;
      if (/^Function/.test(f.type) && !f.body) overloads.add(f.identifier ? f.identifier.value : '');
    }
    const want = (n) => { if (!wanted.has(n)) { wanted.add(n); if (by.has(n)) queue.push(...by.get(n)); } };
    const functions = new Set();
    const make = (x) => {
      if (x.out) return;
      const { s, inner } = x, f = s.type === 'ExportDefaultDeclaration' ? s.decl : inner;
      if (/^Function/.test(f.type)) {
        if (f.identifier) functions.add(key(f.identifier));
        if (f.body && overloads.has(f.identifier ? f.identifier.value : '')) { x.out = []; return; }
      }
      let made = [s];
      switch (s.type) {
        case 'ExportDeclaration': made = [{ ...s, declaration: this.declaration(inner, top, false) }]; break;
        case 'ExportDefaultDeclaration': made = [{ ...s, decl: s.decl.type === 'FunctionExpression' ? this.func(s.decl) : s.decl.type === 'ClassExpression' ? this.klass(s.decl, false) : s.decl }]; break;
        case 'ExportDefaultExpression': case 'TsExportAssignment': {
          const e = bare(s.expression);
          if (s.type === 'TsExportAssignment' ? entity(e) : e.type === 'Identifier') break;
          let name = '_default';
          for (let i = 1; by.has(`${name}#2`); i++) name = `_default_${i}`;
          const id = { ...named(name), ctxt: 2 }, value = plain(e);
          made = [{ type: 'VariableDeclaration', span: s.span, ctxt: 0, kind: 'const', declare: true, declarations: [{ type: 'VariableDeclarator', span: NOWHERE, definite: false, init: null, id: { ...id, typeAnnotation: typed(value ? literal(value) : this.type(e, false, 9037)) } }] }, { ...s, span: NOWHERE, expression: id }];
          break;
        }
        case 'ExportAllDeclaration': case 'ExportNamedDeclaration': case 'TsNamespaceExportDeclaration': case 'TsImportEqualsDeclaration': case 'ImportDeclaration': break;
        case 'VariableDeclaration': {              // (only the ones that are asked for)
          const mine = s.declarations.filter((v) => bound(v.id).some((id) => wanted.has(key(id))));
          x.part = mine.length < s.declarations.length;
          made = [this.variables({ ...s, declarations: mine }, top)];
          x.has = mine.length;
          break;
        }
        default: made = [this.declaration(s, top, false)];
      }
      for (const v of inner.type === 'VariableDeclaration' ? inner.declarations : []) if (v.id.type === 'Identifier' && !v.id.typeAnnotation && v.init && /^(Arrow)?Function/.test(bare(v.init).type)) functions.add(key(v.id));
      x.out = made;
      if (s.type !== 'ImportDeclaration' && !(s.type === 'ExportNamedDeclaration' && s.source)) refer(made, want);
    };
    for (const x of all) if (shows(x.s)) queue.push(x);
    const script = top && !list.some((s) => /^(Import|Export)|^TsExportAssignment$|^TsNamespaceExport/.test(s.type) || (s.type === 'TsImportEqualsDeclaration' && (s.isExport || s.moduleRef.type === 'TsExternalModuleReference')));
    if (script) for (const x of all) { x.names.forEach(want); if (x.inner.type === 'TsModuleDeclaration') queue.push(x); }
    while (queue.length) {
      const x = queue.shift();
      if (x.out && x.part) { const errors = this.errors.length, was = x.has; x.out = null; make(x); if (x.has === was) this.errors.length = errors; } else make(x);
    }
    for (const x of all) this.assigned(x.s, functions, by);
    const body = [];
    let rest = false;
    for (const x of all) {
      const { s, out } = x;
      if (!out) continue;
      if (s.type === 'ImportDeclaration') {
        const specifiers = s.specifiers.filter((i) => wanted.has(key(i.local)));
        if (specifiers.length || !s.specifiers.length) body.push({ ...s, specifiers });
        continue;
      }
      if (out.length === 1 && x.inner.type === 'VariableDeclaration' && !(out[0].declaration || out[0]).declarations.length) continue;
      body.push(...out);
      if (out.length && !/^Export|^TsExport|^TsNamespaceExport|^TsImportEquals/.test(s.type) && !(s.type === 'TsModuleDeclaration' && (s.global || s.id.type === 'StringLiteral'))) rest = true;
    }
    return { body, rest, script };
  }
  // f.a = 1, of a function that shows
  assigned(s, functions, by) {
    if (s.type !== 'ExpressionStatement' || s.expression.type !== 'AssignmentExpression' || s.expression.operator !== '=') return;
    const { left } = s.expression, m = bare(left);
    if (m.type === 'MemberExpression' && m.object.type === 'Identifier' && functions.has(key(m.object)) && !by.get(key(m.object)).some((x) => x.inner.type === 'TsModuleDeclaration')) this.fail(9023, m);
  }

  program(tree) {
    const { body, rest, script } = this.kept(tree.body, true), marked = body.some((s) => /^Export(DefaultExpression|All|Named)|^TsExportAssignment$/.test(s.type)), module = body.some((s) => /^(Import|Export)|^TsImportEquals|^TsExportAssignment$/.test(s.type));
    return { ...tree, body: script || (module && (!rest || marked)) ? body : [...body, NOTHING] };
  }
}
const NOTHING = { type: 'ExportNamedDeclaration', span: NOWHERE, specifiers: [], source: null, typeOnly: false, with: null };

const inside = (p) => p.type === 'TsParameterProperty' ? p.param : p.type === 'Parameter' ? p.pat : p;
// a pattern without its defaults and types
function names(p) {
  switch (p.type) {
    case 'ObjectPattern': return { ...p, properties: p.properties.map((x) => x.type === 'KeyValuePatternProperty' ? { ...x, value: names(x.value) } : x.type === 'AssignmentPatternProperty' ? { ...x, value: null } : names(x)) };
    case 'ArrayPattern': return { ...p, elements: p.elements.map((x) => x && names(x)) };
    case 'RestElement': return { ...p, argument: names(p.argument) };
    case 'AssignmentPattern': return names(p.left);
    default: return p;
  }
}
function bound(p) {
  switch (p.type) {
    case 'Identifier': return [p];
    case 'ObjectPattern': return p.properties.flatMap((x) => x.type === 'KeyValuePatternProperty' ? bound(x.value) : x.type === 'AssignmentPatternProperty' ? [x.key] : bound(x));
    case 'ArrayPattern': return p.elements.flatMap((x) => x ? bound(x) : []);
    case 'RestElement': return bound(p.argument);
    case 'AssignmentPattern': return bound(p.left);
    default: return [];
  }
}
// a member's name, to find the others that have it
function nameOf(k) { const e = k.type === 'Computed' ? bare(k.expression) : k, p = k.type === 'Computed' ? plain(e) : null; return p && p.value !== undefined ? String(p.value) : k.type !== 'Computed' ? String(k.value) : e.type === 'MemberExpression' ? `[${nameOf({ type: 'Computed', expression: e.object })}.${e.property.value}]` : `[${e.value}]`; }
// what a function returns, when that's one expression at the end of all it does; else null
function returns({ body }) {
  if (!body) return null;
  if (body.type !== 'BlockStatement' && body.type !== 'FunctionBody') return body;
  let found = null;
  const look = (s, deep) => {
    if (!s || typeof s !== 'object') return true;
    if (Array.isArray(s)) return s.every((x) => look(x, deep));
    if (s.type === 'ReturnStatement') { if (deep || found) return false; found = s; return true; }
    if (!/Statement$|^SwitchCase$|^CatchClause$/.test(s.type || '') || s.type === 'ExpressionStatement') return true;
    return Object.values(s).every((x) => look(x, true));
  };
  return look(body.stmts, false) && found ? found.argument || null : null;
}
function defined(s) {
  const d = s.type === 'ExportDeclaration' ? s.declaration : s.type === 'ExportDefaultDeclaration' ? s.decl : s;
  switch (d.type) {
    case 'VariableDeclaration': case 'UsingDeclaration': return (d.declarations || d.decls).flatMap((v) => bound(v.id).map(key));
    case 'FunctionDeclaration': case 'ClassDeclaration': case 'FunctionExpression': case 'ClassExpression': return d.identifier ? [key(d.identifier)] : [];
    case 'TsInterfaceDeclaration': case 'TsTypeAliasDeclaration': case 'TsEnumDeclaration': case 'TsImportEqualsDeclaration': return [key(d.id)];
    case 'TsModuleDeclaration': return d.id.type === 'Identifier' && !d.global ? [key(d.id)] : [];
    case 'ImportDeclaration': return d.specifiers.map((x) => key(x.local));
    default: return [];
  }
}
// does it show without being asked for?
function shows(s) {
  switch (s.type) {
    case 'ExportDeclaration': case 'ExportDefaultDeclaration': case 'ExportDefaultExpression': case 'ExportAllDeclaration': case 'ExportNamedDeclaration': case 'TsExportAssignment': case 'TsNamespaceExportDeclaration': return true;
    case 'ImportDeclaration': return !s.specifiers.length;
    case 'TsImportEqualsDeclaration': return !!s.isExport;
    case 'TsModuleDeclaration': return s.global || s.id.type === 'StringLiteral';
    default: return false;
  }
}
function refer(n, want) {
  if (Array.isArray(n)) { for (const x of n) if (x && typeof x === 'object') refer(x, want); return; }
  if (n.type === 'Identifier') { if (n.ctxt > 1) want(key(n)); if (n.typeAnnotation) refer(n.typeAnnotation, want); return; }
  for (const k in n) if (k !== 'span' && n[k] !== null && typeof n[k] === 'object') refer(n[k], want);
}

// ---- the text, with the /** ... */ that stood before what is left
class Declarations extends Printer {
  constructor(src) { super(); this.src = src; const { at } = new Edits(src); this.at = at; }
  doc(n) {
    if (!n.span || n.span.start < 1) return;
    let e = this.at(n.span.start), found = [];
    for (;;) {
      while (e > 0 && /\s/.test(this.src[e - 1])) e--;
      if (!this.src.startsWith('*/', e - 2)) break;
      let s = this.src.lastIndexOf('/*', e - 4);
      if (s < 0) break;
      for (let p = this.src.lastIndexOf('/*', s - 1); s > 0 && p >= 0 && !this.src.slice(p + 2, s).includes('*/') && !this.src.slice(p, s).includes('\n\n'); p = this.src.lastIndexOf('/*', p - 1)) { s = p; if (!p) break; }
      if (/^\/\*[*!]/.test(this.src.slice(s, s + 3)) && s + 4 < e) found.unshift(this.src.slice(s, e));
      e = s;
    }
    for (const c of found) { c.split(/\r?\n/).forEach((l, i) => { if (i) { this.line(); this.raw(/^\s*\*/.test(l) ? ' ' + l.trim() : l); } else this.raw(l); }); this.line(); }
  }
  statement(s) { this.doc(s); super.statement(s); }
  member(m) { this.doc(m); super.member(m); if (m.type === 'TsIndexSignature') this.end(); }
  typeMember(m) { this.doc(m); super.typeMember(m); }
  declaration(d) {
    if (d.type !== 'TsEnumDeclaration') return super.declaration(d);
    this.w(`${d.declare ? 'declare ' : ''}${d.isConst ? 'const ' : ''}enum `);
    this.expr(d.id);
    this.lines(' {', d.members, '}', ',', (m) => { this.doc(m); this.expr(m.id); if (m.init) { this.w(' = '); this.expr(m.init, 1); } }, '', true);
  }
}

// { code, errors: [{ code, text, line, column }] }
function dts(src, options) {
  const maker = new Maker(), tree = parse(src, { syntax: 'typescript', ...options }, true), made = maker.program(tree), p = new Declarations(src);
  const errors = maker.errors.map(([code, n]) => { const at = p.at((n.span || n.spread || NOWHERE).start || 1), before = src.slice(0, at); return { code, text: ERRORS[code], line: before.split('\n').length, column: at - before.lastIndexOf('\n') }; });
  return { code: p.program(made), errors };
}
module.exports = { dts };
