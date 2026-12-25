'use strict';
// The numbers (`ctxt`) that SWC's parse() gives to names: two names are the same thing where name and number are the same.
// 1: declared nowhere in the file, 2: at its top level, from 3 on: in a scope of its own, numbered as they are first used.
// Names that name nothing by themselves (keys, labels, what an import is called elsewhere) have 0.

class Scope {
  constructor(outer, fn) { this.outer = outer; this.fn = fn; this.names = new Set(); this.id = 0; this.open = false; }
}
const SKIP = new Set(['type', 'span', 'ctxt', 'bodyCtxt', 'value', 'raw', 'kind', 'operator']);

class Names {
  constructor(program) {
    this.next = 3;
    this.sloppy = program.type === 'Script';
    this.scope = new Scope(null, true);
    this.scope.id = 2;
    this.hoist(program.body, this.scope);
    this.vars(program.body, this.scope);
    this.each(program.body);
  }
  id(s) { return s.id || (s.id = this.next++); }
  mark(n) {
    let s = this.scope;
    while (s && !s.names.has(n.value)) s = s.outer;
    n.ctxt = s ? this.id(s) : 1;
  }
  inside(fn, f) { const s = new Scope(this.scope, fn); this.scope = s; f(s); this.scope = s.outer; }

  // ---- what is declared
  pattern(p, s) {
    switch (p && p.type) {
      case 'Identifier': s.names.add(p.value); break;
      case 'ArrayPattern': for (const x of p.elements) this.pattern(x, s); break;
      case 'ObjectPattern': for (const x of p.properties) this.pattern(x.type === 'AssignmentPatternProperty' ? x.key : x.type === 'KeyValuePatternProperty' ? x.value : x, s); break;
      case 'RestElement': this.pattern(p.argument, s); break;
      case 'AssignmentPattern': this.pattern(p.left, s); break;
      case 'TsParameterProperty': this.pattern(p.param, s); break;
      case 'Parameter': this.pattern(p.pat, s); break;
    }
  }
  // A function in a block of a script is the whole function's, unless a `let` between them has its name.
  outside(d, s) {
    if (!this.sloppy || s.fn || d.async || d.generator || !d.identifier) return false;
    for (let o = s.outer; !o.fn; o = o.outer) if (o.names.has(d.identifier.value)) return false;
    return true;
  }
  // by the statements themselves
  hoist(list, s) {
    for (let d of list) {
      if (d.type === 'ExportDeclaration') d = d.declaration; else if (d.type === 'ExportDefaultDeclaration') d = d.decl;
      switch (d.type) {
        case 'VariableDeclaration': if (d.kind !== 'var') for (const v of d.declarations) this.pattern(v.id, s); break;
        case 'UsingDeclaration': for (const v of d.decls) this.pattern(v.id, s); break;
        case 'FunctionDeclaration': if (this.outside(d, s)) break;     // falls through
        case 'ClassDeclaration': case 'FunctionExpression': case 'ClassExpression': if (d.identifier) s.names.add(d.identifier.value); break;
        case 'ImportDeclaration': for (const x of d.specifiers) s.names.add(x.local.value); break;
        case 'TsTypeAliasDeclaration': { let o = s; while (!o.fn) o = o.outer; o.names.add(d.id.value); break; }      // (a block's too, as SWC has it)
        case 'TsInterfaceDeclaration': case 'TsEnumDeclaration': case 'TsImportEqualsDeclaration': s.names.add(d.id.value); break;
        case 'TsModuleDeclaration': if (d.id.type === 'Identifier' && !d.global) s.names.add(d.id.value); break;
      }
    }
  }
  // by `var`, also in the blocks among them
  vars(list, s) { for (const x of list) this.varsOf(x, s); }
  varsOf(n, s) {
    if (!n) return;
    switch (n.type) {
      case 'ExportDeclaration': this.varsOf(n.declaration, s); break;
      case 'VariableDeclaration': if (n.kind === 'var') for (const v of n.declarations) this.pattern(v.id, s); break;
      case 'BlockStatement': this.vars(n.stmts, s); this.lifted(n.stmts, s); break;
      case 'IfStatement': this.varsOf(n.consequent, s); this.varsOf(n.alternate, s); break;
      case 'ForStatement': this.varsOf(n.init, s); this.varsOf(n.body, s); break;
      case 'ForInStatement': case 'ForOfStatement': this.varsOf(n.left, s); this.varsOf(n.body, s); break;
      case 'WhileStatement': case 'DoWhileStatement': case 'LabeledStatement': case 'WithStatement': this.varsOf(n.body, s); break;
      case 'TryStatement': this.varsOf(n.block, s); if (n.handler) this.varsOf(n.handler.body, s); this.varsOf(n.finalizer, s); break;
      case 'SwitchStatement': for (const c of n.cases) { this.vars(c.consequent, s); this.lifted(c.consequent, s); } break;
    }
  }

  lifted(list, s) {
    if (this.sloppy) for (const d of list) if (d.type === 'FunctionDeclaration' && !d.async && !d.generator) s.names.add(d.identifier.value);
  }

  // ---- what is used
  each(list) { for (const x of list) if (x) this.visit(x); }
  children(n) {
    for (const k in n) {
      if (SKIP.has(k)) { if (k !== 'value' || typeof n.value !== 'object') continue; }
      const v = n[k];
      if (v === null || typeof v !== 'object') continue;
      if (Array.isArray(v)) { for (const x of v) if (x !== null && typeof x === 'object') this.visit(x); } else this.visit(v);
    }
  }
  key(k) { if (k.type === 'Computed') this.visit(k.expression); }
  types(p) { if (p) { for (const t of p.parameters) this.scope.names.add(t.name.value); this.visit(p); } }
  // f: its parameters and body, in a scope that is `ctxt` of f
  func(f, params = f.params) {
    for (const p of params) if (p.decorators) this.each(p.decorators);
    f.ctxt = this.next++;
    if (f.decorators) this.each(f.decorators);
    this.inside(true, (s) => {
      s.id = f.ctxt;
      this.types(f.typeParameters);
      for (const p of params) this.pattern(p, s);
      if (f.thisParam) this.visit(f.thisParam);
      this.each(params);
      if (f.returnType) this.visit(f.returnType);
      if (f.body && f.body.stmts) { this.hoist(f.body.stmts, s); this.vars(f.body.stmts, s); }
      if (f.body) { if (f.body.stmts) this.each(f.body.stmts); else this.visit(f.body); }
    });
  }
  klass(c, named) {
    if (c.decorators) this.each(c.decorators);
    if (c.superClass) this.visit(c.superClass);
    this.inside(false, () => {
      this.types(c.typeParams);
      if (named) { this.scope.names.add(named.value); this.mark(named); }
      if (c.superTypeParams) this.visit(c.superTypeParams);
      if (c.implements) this.each(c.implements);
      this.each(c.body);
    });
  }
  visit(n) {
    switch (n.type) {
      case undefined: return this.children(n);
      case 'Parameter': return this.visit(n.pat);
      case 'TsParameterProperty': return this.visit(n.param);
      case 'Identifier': this.mark(n); if (n.typeAnnotation) this.visit(n.typeAnnotation); return undefined;
      case 'StringLiteral': case 'NumericLiteral': case 'BooleanLiteral': case 'NullLiteral': case 'BigIntLiteral': case 'RegExpLiteral': case 'PrivateName': case 'TsKeywordType': case 'JSXText': case 'TemplateElement': return undefined;
      case 'BlockStatement': return this.inside(false, (s) => { n.ctxt = this.id(s); this.hoist(n.stmts, s); this.each(n.stmts); });
      case 'FunctionDeclaration': if (n.identifier) this.mark(n.identifier); return this.func(n);
      case 'FunctionExpression':
        if (!n.identifier) return this.func(n);
        if (this.named) { this.named = false; this.mark(n.identifier); return this.func(n); }
        return this.inside(false, (s) => { s.names.add(n.identifier.value); this.mark(n.identifier); this.func(n); });
      case 'ArrowFunctionExpression': return this.func(n);
      case 'ClassDeclaration': this.mark(n.identifier); return this.klass(n);
      case 'ClassExpression':
        if (!n.identifier) return this.klass(n);
        if (this.named) { this.named = false; this.mark(n.identifier); return this.klass(n); }
        return this.klass(n, n.identifier);
      case 'ExportDefaultDeclaration': this.named = true; this.visit(n.decl); this.named = false; return undefined;
      case 'ClassMethod': case 'PrivateMethod': this.key(n.key); return this.func(n.function);
      case 'Constructor': return this.func(n);
      case 'ClassProperty': case 'PrivateProperty': case 'AutoAccessor': this.each(n.decorators || []); this.key(n.key); if (n.typeAnnotation) this.visit(n.typeAnnotation); if (n.value) this.visit(n.value); return undefined;
      case 'MethodProperty': this.key(n.key); return this.func(n);
      case 'GetterProperty': case 'SetterProperty': this.key(n.key); if (n.function) return this.func(n.function); return this.inside(true, (s) => {
        if (n.param) this.pattern(n.param, s);
        if (n.body) { this.hoist(n.body.stmts, s); this.vars(n.body.stmts, s); }
        if (n.param) this.visit(n.param);
        if (n.typeAnnotation) this.visit(n.typeAnnotation);
        if (n.body) this.each(n.body.stmts);
      });
      case 'KeyValueProperty': case 'KeyValuePatternProperty': this.key(n.key); return this.visit(n.value);
      case 'MemberExpression': this.visit(n.object); return this.key(n.property);
      case 'SuperPropExpression': return this.key(n.property);
      case 'MetaProperty': return undefined;
      case 'LabeledStatement': return this.visit(n.body);
      case 'BreakStatement': case 'ContinueStatement': return undefined;
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': return this.inside(false, (s) => { const d = n.init || n.left; if (d) this.hoist([d], d.type === 'UsingDeclaration' ? s.outer : s); this.children(n); });
      case 'CatchClause': return this.inside(false, (s) => {
        this.pattern(n.param, s);
        this.hoist(n.body.stmts, s);
        if (n.param) this.visit(n.param);
        n.body.ctxt = this.id(s);
        this.each(n.body.stmts);
      });
      case 'SwitchStatement': this.visit(n.discriminant); return this.inside(false, (s) => {
        for (const c of n.cases) this.hoist(c.consequent, s);
        for (const c of n.cases) if (c.test) this.visit(c.test);
        n.bodyCtxt = this.id(s);
        for (const c of n.cases) this.each(c.consequent);
      });
      case 'ImportDeclaration': for (const x of n.specifiers) this.mark(x.local); return undefined;
      case 'ExportNamedDeclaration': case 'ExportAllDeclaration': return n.source ? undefined : this.children(n);
      case 'JSXMemberExpression': return this.visit(n.object);
      case 'JSXNamespacedName': return undefined;
      case 'JSXAttribute': return n.value ? this.visit(n.value) : undefined;
      case 'StaticBlock': return this.inside(true, (s) => { n.body.ctxt = this.id(s); this.hoist(n.body.stmts, s); this.vars(n.body.stmts, s); this.each(n.body.stmts); });
      case 'TsTupleElement': return this.visit(n.ty);
      case 'TsImportType': return n.typeArguments ? this.visit(n.typeArguments) : undefined;
      case 'TsMappedType': this.scope.names.add(n.typeParam.name.value); return this.children(n);
      case 'TsFunctionType': case 'TsConstructorType': case 'TsCallSignatureDeclaration': case 'TsConstructSignatureDeclaration': return this.signature(n);
      case 'TsIndexSignature': if (this.scope.open) for (const x of n.params) this.pattern(x, this.scope); return this.children(n);
      case 'TsTypeAliasDeclaration': this.mark(n.id); return this.inside(false, () => { this.types(n.typeParams); this.visit(n.typeAnnotation); });
      case 'TsInterfaceDeclaration': this.mark(n.id); return this.inside(false, (s) => { s.open = !!n.typeParams; this.types(n.typeParams); this.each(n.extends); this.each(n.body.body); });
      case 'TsEnumDeclaration': this.mark(n.id); for (const m of n.members) if (m.init) this.visit(m.init); return undefined;
      case 'TsModuleDeclaration': if (n.global) n.id.ctxt = 2; else if (n.id.type === 'Identifier') this.mark(n.id); return this.moduleBody(n.body);
      case 'TsQualifiedName': return this.visit(n.left);
      case 'TsPropertySignature': case 'TsMethodSignature': case 'TsGetterSignature': case 'TsSetterSignature': if (n.computed) this.visit(n.key); return this.signature(n);
      default: return this.children(n);
    }
  }
  moduleBody(b) {
    if (!b) return;
    this.inside(true, (s) => {
      for (; b.type === 'TsNamespaceDeclaration'; b = b.body) { s.names.add(b.id.value); this.mark(b.id); }
      this.hoist(b.body, s);
      this.vars(b.body, s);
      this.each(b.body);
    });
  }
  signature(n) {
    this.inside(false, (s) => { if (n.typeParams) for (const x of n.params) this.pattern(x, s); for (const k of ['typeParams', 'params', 'param', 'typeAnnotation', 'typeAnn']) { const v = n[k]; if (!v) continue; if (k === 'typeParams') this.types(v); else if (Array.isArray(v)) this.each(v); else this.visit(v); } });
  }
}

module.exports = { number: (program) => { new Names(program); return program; } };
