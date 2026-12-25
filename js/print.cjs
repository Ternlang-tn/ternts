'use strict';
// SWC's syntax tree (ast.cjs) as source, set out as SWC does it. A tree that was changed by hand gets the parentheses it
// needs, which SWC leaves to whoever changes it.

const LEVEL = { '??': 1, '||': 2, '&&': 3, '|': 4, '^': 5, '&': 6, '==': 7, '!=': 7, '===': 7, '!==': 7, '<': 8, '>': 8, '<=': 8, '>=': 8, in: 8, instanceof: 8, '<<': 9, '>>': 9, '>>>': 9, '+': 10, '-': 10, '*': 11, '/': 11, '%': 11, '**': 12 };
const SEQUENCE = 0, ASSIGN = 1, CONDITION = 2, BINARY = 3, UNARY = 17, UPDATE = 18, CALL = 19, PRIMARY = 20;       // (BINARY + LEVEL is 4 to 15)

function level(e) {
  switch (e.type) {
    case 'SequenceExpression': return SEQUENCE;
    case 'AssignmentExpression': case 'ArrowFunctionExpression': case 'YieldExpression': return ASSIGN;
    case 'ConditionalExpression': return CONDITION;
    case 'BinaryExpression': return BINARY + LEVEL[e.operator];
    case 'TsAsExpression': case 'TsSatisfiesExpression': return BINARY + 8;
    case 'TsConstAssertion': return BINARY + 8;
    case 'UnaryExpression': case 'AwaitExpression': case 'TsTypeAssertion': return UNARY;
    case 'UpdateExpression': return UPDATE;
    case 'NumericLiteral': return e.value < 0 ? UNARY : PRIMARY;
    default: return PRIMARY;
  }
}
// Does it begin with something that means another thing at the start of a statement, or of an arrow function's body?
function begins(e, body) {
  for (;;) {
    switch (e.type) {
      case 'ObjectExpression': case 'ObjectPattern': return true;
      case 'FunctionExpression': case 'ClassExpression': return !body;
      case 'SequenceExpression': e = e.expressions[0]; break;
      case 'AssignmentExpression': case 'BinaryExpression': e = e.left; break;
      case 'ConditionalExpression': e = e.test; break;
      case 'MemberExpression': e = e.object; break;
      case 'CallExpression': e = e.callee; break;
      case 'TaggedTemplateExpression': e = e.tag; break;
      case 'OptionalChainingExpression': e = e.base; break;
      case 'UpdateExpression': if (e.prefix) return false; e = e.argument; break;
      case 'TsAsExpression': case 'TsSatisfiesExpression': case 'TsConstAssertion': case 'TsNonNullExpression': case 'TsInstantiation': e = e.expression; break;
      default: return false;
    }
  }
}
const calls = (e) => e.type === 'CallExpression' || e.type === 'OptionalChainingExpression' || (e.type === 'MemberExpression' && calls(e.object)) || (e.type === 'TaggedTemplateExpression' && calls(e.tag)) || (e.type === 'TsNonNullExpression' && calls(e.expression));

const quoted = (s) => {                            // (what ast.cjs gives for half of a pair is its escape already)
  const q = s.includes('"') && !s.includes("'") ? "'" : '"';
  return q + s.replace(/\\(?=\\{2}u[\da-fA-F]{4})|\\{1,2}u[\da-fA-F]{4}|\\|[\ud800-\udfff]|[\x7f-\xff\ufeff]|[\n\r\u2028\u2029\0\b\f\v\t]|["']/g, (c) => c.length > 1 ? c : c === q ? '\\' + c : c === '"' || c === "'" ? c : { '\\': '\\\\', '\n': '\\n', '\r': '\\r', '\0': '\\0', '\b': '\\b', '\f': '\\f', '\v': '\\v', '\t': '\t' }[c] ?? (c < '\u0100' ? '\\x' + c.charCodeAt(0).toString(16) : '\\u' + c.charCodeAt(0).toString(16).toUpperCase())) + q;
};
const old = (raw) => /\\u\{/.test(raw);

class Printer {
  constructor() { this.out = ''; this.depth = 0; this.marks = []; }

  w(s) { this.out += s; }
  raw(s) { this.out += s; }                        // (text that isn't ours to change: strings, templates, JSX)
  end() { this.out += ';'; }
  line() { this.out += '\n' + '    '.repeat(this.depth); }
  mark(n) { if (n && n.span && n.span.start > 0) this.marks.push(this.out.length, n.span.start); }

  gap() { this.line(); }                           // after a decorator

  // open, one item to a line, close
  lines(open, items, close, sep, one, last = '', tall = false) {
    this.w(open);
    if (items.length) {
      this.depth++;
      items.forEach((x, i) => { this.line(); one(x); this.w(i < items.length - 1 ? sep : last); });
      this.depth--;
      this.line();
    } else if (tall) this.line();
    this.w(close);
  }
  list(items, one) { items.forEach((x, i) => { if (i) this.w(', '); one(x); }); }

  program(p) {
    if (p.interpreter) this.raw(`#!${p.interpreter}\n`);
    p.body.forEach((s) => { this.statement(s); if (s.type !== 'BlockStatement') this.line(); });
    return this.out;
  }

  // ---- statements
  block(b) { this.mark(b); this.lines('{', b.stmts, '}', '', (s) => this.statement(s)); }
  // what an if or a loop does; returns whether it was a block
  body(s, space = '') { this.w(space); this.statement(s); return s.type === 'BlockStatement'; }

  statement(s) {
    this.mark(s);
    switch (s.type) {
      case 'BlockStatement': return this.block(s);
      case 'EmptyStatement': return this.w(';');
      case 'ExpressionStatement': {
        const wrap = begins(s.expression, false) || (s.expression.type === 'MemberExpression' && s.expression.object.type === 'Identifier' && s.expression.object.value === 'let' && s.expression.property.type === 'Computed');
        if (wrap) this.w('(');
        this.expr(s.expression, SEQUENCE);
        if (wrap) this.w(')'); return this.end();
      }
      case 'DebuggerStatement': this.w('debugger'); return this.end();
      case 'ReturnStatement': case 'ThrowStatement':
        this.w(s.type === 'ReturnStatement' ? 'return' : 'throw');
        if (s.argument) { this.w(' '); this.expr(s.argument, SEQUENCE); }
        return this.end();
      case 'BreakStatement': case 'ContinueStatement': this.w(s.type === 'BreakStatement' ? 'break' : 'continue'); if (s.label) { this.w(' '); this.expr(s.label); } return this.end();
      case 'LabeledStatement': this.expr(s.label); this.w(': '); return this.statement(s.body);
      case 'IfStatement': {
        this.w('if (');
        this.expr(s.test, SEQUENCE);
        this.w(') ');
        const { consequent: c } = s, wrap = s.alternate && dangling(c);
        if (wrap) this.block({ type: 'BlockStatement', stmts: [c] }); else this.statement(c);
        if (s.alternate) { if (wrap || c.type === 'BlockStatement') this.w(' '); else this.line(); this.w('else '); this.statement(s.alternate); }
        return;
      }
      case 'WhileStatement': this.w('while('); this.expr(s.test, SEQUENCE); this.w(')'); return this.body(s.body);
      case 'WithStatement': this.w('with ('); this.expr(s.object, SEQUENCE); this.w(')'); return this.body(s.body);
      case 'DoWhileStatement':
        this.w('do ');
        if (this.body(s.body)) this.w('while ('); else { this.line(); this.w('while ('); }
        this.expr(s.test, SEQUENCE);
        this.w(')');
        return this.end();
      case 'ForStatement':
        this.w('for(');
        if (s.init) this.head(s.init);
        this.w(';');
        if (s.test) { this.w(' '); this.expr(s.test, SEQUENCE); }
        this.w(';');
        if (s.update) { this.w(' '); this.expr(s.update, SEQUENCE); }
        this.w(')');
        return this.body(s.body);
      case 'ForInStatement': case 'ForOfStatement': {
        const of = s.type === 'ForOfStatement';
        this.w(of ? s.await ? 'for await (' : 'for (' : 'for(');
        const name = of && !s.await && s.left.type === 'Identifier' && s.left.value === 'async';
        if (name) this.w('(');
        this.head(s.left);
        this.w((name ? ')' : '') + (of ? ' of ' : ' in '));
        this.expr(s.right, of ? ASSIGN : SEQUENCE);
        this.w(')');
        return this.body(s.body);
      }
      case 'SwitchStatement':
        this.w('switch(');
        this.expr(s.discriminant, SEQUENCE);
        this.w('){');
        this.depth++;
        for (const c of s.cases) {
          this.line();
          this.mark(c);
          if (c.test) { this.w('case '); this.expr(c.test, SEQUENCE); this.w(':'); } else this.w('default:');
          this.depth++;
          for (const x of c.consequent) { this.line(); this.statement(x); }
          this.depth--;
        }
        this.depth--;
        this.line();
        return this.w('}');
      case 'TryStatement':
        this.w('try ');
        this.block(s.block);
        if (s.handler) {
          this.mark((this.w(' '), s.handler));
          this.w('catch ');
          if (s.handler.param) { this.w('('); this.pattern(s.handler.param); this.w(')'); }
          this.w(' ');
          this.block(s.handler.body);
        }
        if (s.finalizer) { this.w(' finally'); this.block(s.finalizer); }
        return;
      default: return this.declaration(s);
    }
  }
  head(x) {
    if (x.type === 'VariableDeclaration' || x.type === 'UsingDeclaration') { this.noIn = true; this.variables(x); this.noIn = false; } else if (/Pattern$|^Identifier$/.test(x.type)) this.pattern(x);
    else { const wrap = x.type !== 'MemberExpression' && hasIn(x); if (wrap) this.w('('); this.expr(x, SEQUENCE); if (wrap) this.w(')'); }
  }
  variables(d) {
    this.mark(d);
    const { noIn } = this;
    this.noIn = false;
    if (d.declare) this.w('declare ');
    this.w((d.type === 'UsingDeclaration' ? d.isAwait ? 'await using' : 'using' : d.kind) + ' ');
    this.list(d.declarations || d.decls, (v) => {
      this.mark(v);
      this.pattern(v.id, v.definite);
      if (v.init) { this.w(' = '); const wrap = noIn && hasIn(v.init); if (wrap) this.w('('); this.expr(v.init, ASSIGN); if (wrap) this.w(')'); }
    });
  }

  declaration(d) {
    const declare = d.declare ? 'declare ' : '';
    switch (d.type) {
      case 'VariableDeclaration': case 'UsingDeclaration': this.variables(d); return this.end();
      case 'FunctionDeclaration': this.w(declare); return this.func(d, d.identifier);
      case 'ClassDeclaration': return this.klass(d);
      case 'TsInterfaceDeclaration':
        this.w(`${declare}interface `);
        this.expr(d.id);
        this.opt(d.typeParams);
        if (d.extends.length) { this.w(' extends '); this.list(d.extends, (x) => this.type(x)); }
        this.w(' ');
        this.mark(d.body);
        return this.members(d.body.body);
      case 'TsTypeAliasDeclaration': this.w(`${declare}type `); this.expr(d.id); this.opt(d.typeParams); this.w(' = '); this.type(d.typeAnnotation); return this.end();
      case 'TsEnumDeclaration':
        this.w(`${declare}${d.isConst ? 'const ' : ''}enum `);
        this.expr(d.id);
        return this.lines(' {', d.members, '}', ',', (m) => { this.mark(m); this.expr(m.id); if (m.init) { this.w(' = '); this.expr(m.init, ASSIGN); } }, '', true);
      case 'TsModuleDeclaration':
        this.w(declare);
        if (!d.global) this.w(d.id.type === 'StringLiteral' ? 'module ' : 'namespace ');          // (`module X` is the old way to write it)
        this.expr(d.id);
        if (!d.body) return this.compact && this.end();
        return this.moduleBody(d.body);
      case 'ImportDeclaration': return this.imported(d);
      case 'ExportDeclaration':
        this.decorators(d.declaration.decorators);
        this.w('export ');
        return d.declaration.type === 'ClassDeclaration' ? this.klass(d.declaration, true) : (this.mark(d.declaration), this.declaration(d.declaration));
      case 'ExportDefaultDeclaration':
        this.w('export default ');
        this.mark(d.decl);
        return d.decl.type === 'FunctionExpression' ? this.func(d.decl, d.decl.identifier) : d.decl.type === 'ClassExpression' ? this.klass(d.decl) : this.declaration(d.decl);
      case 'ExportDefaultExpression': { this.w('export default '); const wrap = begins(d.expression, false) && !['ObjectExpression'].includes(d.expression.type) && /^(Function|Class)/.test(first(d.expression).type); if (wrap) this.w('('); this.expr(d.expression, ASSIGN); if (wrap) this.w(')'); return this.end(); }
      case 'ExportAllDeclaration': this.w(`export ${d.typeOnly ? 'type ' : ''}* from `); this.expr(d.source); return this.attributes(d);
      case 'ExportNamedDeclaration': {
        this.w(`export ${d.typeOnly ? 'type ' : ''}`);
        const space = d.specifiers.find((s) => s.type === 'ExportNamespaceSpecifier'), names = d.specifiers.filter((s) => s.type === 'ExportSpecifier'), other = d.specifiers.find((s) => s.type === 'ExportDefaultSpecifier');
        if (other) { this.expr(other.exported); if (space || names.length) this.w(', '); }
        if (space) { this.mark(space); this.w('* as '); this.expr(space.name); if (names.length) this.w(', '); }
        if (names.length || (!space && !other)) {
          this.w('{ ');
          this.list(names, (s) => { this.mark(s); if (s.isTypeOnly) this.w('type '); this.expr(s.orig); if (s.exported) { this.w(' as '); this.expr(s.exported); } });
          this.w(names.length ? ' }' : '}');
        }
        if (d.source) { this.w(' from '); this.expr(d.source); }
        return this.attributes(d);
      }
      case 'TsImportEqualsDeclaration':
        this.w(`${d.isExport ? 'export ' : ''}import ${d.isTypeOnly ? 'type ' : ''}`);
        this.expr(d.id);
        this.w(' = ');
        if (d.moduleRef.type === 'TsExternalModuleReference') { this.w('require('); this.expr(d.moduleRef.expression); this.w(')'); } else this.type(d.moduleRef);
        return this.end();
      case 'TsExportAssignment': this.w('export = '); this.expr(d.expression, ASSIGN); return this.compact && this.end();
      case 'TsNamespaceExportDeclaration': this.w('export as namespace '); this.expr(d.id); return this.end();
      default: throw new TypeError(`\`print\`: ${d.type} is not a statement`);
    }
  }
  moduleBody(b) {
    if (b.type === 'TsNamespaceDeclaration') { this.w('.'); this.expr(b.id); return this.moduleBody(b.body); }
    this.w(' ');
    this.mark(b);
    this.lines('{', b.body, '}', '', (s) => this.statement(s), '', true);
  }
  attributes(d) {
    const a = d.with || d.asserts;
    if (a) { this.w(' with '); this.expr(a); }
    this.end();
  }
  imported(d) {
    this.w(`import ${d.typeOnly ? 'type ' : ''}${d.phase && d.phase !== 'evaluation' ? d.phase + ' ' : ''}`);
    const names = d.specifiers.filter((s) => s.type === 'ImportSpecifier'), rest = d.specifiers.filter((s) => s.type !== 'ImportSpecifier');
    this.list(rest, (s) => { this.mark(s); if (s.type === 'ImportNamespaceSpecifier') this.w('* as '); this.expr(s.local); });
    if (names.length) {
      this.w(rest.length ? ', { ' : '{ ');
      this.list(names, (s) => { this.mark(s); if (s.isTypeOnly) this.w('type '); if (s.imported) { this.expr(s.imported); this.w(' as '); } this.expr(s.local); });
      this.w(' }');
    }
    if (d.specifiers.length) this.w(' from ');
    this.expr(d.source);
    this.attributes(d);
  }

  // ---- functions and classes
  func(f, name) {
    this.w(`${f.async ? 'async ' : ''}function${f.generator ? '*' : ''}${name ? ' ' : ''}`);
    if (name) this.expr(name);
    this.rest(f, ' ');
  }
  // from the type parameters on; space: what is before the body
  rest(f, space, ending = ';') {
    this.opt(f.typeParameters);
    this.w('(');
    const params = f.thisParam ? [f.thisParam, ...f.params] : f.params;
    this.list(params, (p) => this.param(p));
    this.w(')');
    if (f.returnType) this.annotation(f.returnType);
    if (f.body) { this.w(f.returnType && !space ? '' : space); this.block(f.body); } else if (ending) this.end();
  }
  param(p) {
    this.mark(p);
    if (p.type === 'TsThisParameter') { this.w('this'); if (p.typeAnnotation) this.annotation(p.typeAnnotation); return; }
    if (p.decorators && p.decorators.length) { this.line(); this.decorators(p.decorators); }
    if (p.type === 'TsParameterProperty') { this.w(`${p.accessibility ? p.accessibility + ' ' : ''}${p.override ? 'override ' : ''}${p.readonly ? 'readonly ' : ''}`); return this.pattern(p.param); }
    this.pattern(p.pat || p);
  }
  decorators(list) {
    for (const d of list || []) {
      this.mark(d);
      this.w('@');
      const plain = (e) => e.type === 'Identifier' || (e.type === 'MemberExpression' && e.property.type !== 'Computed' && plain(e.object)), e = d.expression;
      if (plain(e) || (e.type === 'CallExpression' && plain(e.callee)) || e.type === 'ParenthesisExpression') this.expr(e); else { this.w('('); this.expr(e, SEQUENCE); this.w(')'); }
      this.gap();
    }
  }
  klass(c, decorated) {
    if (!decorated) this.decorators(c.decorators);
    this.w(`${c.declare ? 'declare ' : ''}${c.isAbstract ? 'abstract ' : ''}class`);
    if (c.identifier) { this.w(' '); this.expr(c.identifier); }
    this.opt(c.typeParams);
    if (c.superClass) { this.w(' extends '); this.expr(c.superClass, CALL); this.opt(c.superTypeParams); }
    if (c.implements && c.implements.length) { this.w(' implements '); this.list(c.implements, (x) => this.type(x)); }
    this.lines(' {', c.body, '}', '', (m) => this.member(m), '', true);
  }
  member(m) {
    this.mark(m);
    const words = () => {
      if (m.declare) this.w('declare ');
      if (m.accessibility) this.w(m.accessibility + ' ');
      if (m.isStatic) this.w('static ');
      if (m.isAbstract) this.w('abstract ');
      if (m.isOverride) this.w('override ');
      if (m.readonly) this.w('readonly ');
    };
    switch (m.type) {
      case 'EmptyStatement': return this.w(';');
      case 'StaticBlock': this.w('static'); return this.block(m.body);
      case 'TsIndexSignature': if (m.static) this.w('static '); this.typeMember(m); return this.compact && this.end();
      case 'Constructor':
        if (m.accessibility) this.w(m.accessibility + ' ');
        this.w('constructor');
        return this.rest(m, '');
      case 'ClassMethod': case 'PrivateMethod': {
        const f = m.function;
        this.decorators(f.decorators);
        words();
        if (f.async) this.w('async ');
        if (m.kind !== 'method') this.w(m.kind === 'getter' ? 'get ' : 'set ');
        if (f.generator) this.w('*');
        this.key(m.key);
        if (m.isOptional) this.w('?');
        return this.rest(f, ' ');
      }
      case 'ClassProperty': case 'PrivateProperty': case 'AutoAccessor':
        this.decorators(m.decorators);
        words();
        if (m.type === 'AutoAccessor') this.w('accessor ');
        this.key(m.key);
        if (m.isOptional) this.w('?'); else if (m.definite) this.w('!');
        if (m.typeAnnotation) this.annotation(m.typeAnnotation);
        if (m.value) { this.w(' = '); this.expr(m.value, ASSIGN); }
        return this.end();
      default: throw new TypeError(`\`print\`: ${m.type} is not a class member`);
    }
  }
  key(k) {
    if (k.type === 'Computed') { this.mark(k); this.w('['); this.expr(k.expression, ASSIGN); return this.w(']'); }
    this.expr(k);
  }

  // ---- patterns
  pattern(p, definite) {
    switch (p.type) {
      case 'Identifier': this.mark(p); this.w(p.value); break;
      case 'ArrayPattern': this.mark(p); this.w('['); p.elements.forEach((x, i) => { if (i) this.w(', '); if (x) this.pattern(x); }); if (p.elements.length && !p.elements[p.elements.length - 1]) this.w(', '); this.w(']'); break;
      case 'ObjectPattern': this.mark(p); this.w(p.properties.length ? '{ ' : '{'); this.list(p.properties, (x) => {
        if (x.type === 'KeyValuePatternProperty') { this.key(x.key); this.w(': '); this.pattern(x.value); } else if (x.type === 'AssignmentPatternProperty') { this.mark(x); this.w(x.key.value); if (x.value) { this.w(' = '); this.expr(x.value, ASSIGN); } } else this.pattern(x);
      }); this.w(p.properties.length ? ' }' : '}'); break;
      case 'RestElement': this.mark(p); this.w('...'); this.pattern(p.argument); break;
      case 'AssignmentPattern': this.mark(p); this.pattern(p.left); this.w(' = '); return this.expr(p.right, ASSIGN);
      default: return this.expr(p, CALL);
    }
    if (p.optional) this.w('?');
    if (p.typeAnnotation) this.annotation(p.typeAnnotation, definite);
  }

  // ---- expressions
  expr(e, least = PRIMARY) {
    if (level(e) < least && e.type !== 'Super') { this.w('('); this.expr(e, SEQUENCE); return this.w(')'); }
    this.mark(e);
    switch (e.type) {
      case 'Identifier': return this.w(e.value);
      case 'PrivateName': return this.w('#' + e.value);
      case 'ThisExpression': return this.w('this');
      case 'Super': return this.w('super');
      case 'Import': return this.w(e.phase && e.phase !== 'evaluation' ? `import.${e.phase}` : 'import');
      case 'NullLiteral': return this.w('null');
      case 'BooleanLiteral': return this.w(String(e.value));
      case 'StringLiteral': return this.raw(typeof e.raw === 'string' && !old(e.raw) ? e.raw : quoted(e.value));
      case 'NumericLiteral': return this.w(this.digits(e));
      case 'BigIntLiteral': return this.w((e.raw && !this.compact && e.raw.replace(/_/g, '')) || (Array.isArray(e.value) ? e.value[1].reduceRight((n, d) => (n << 32n) + BigInt(d), 0n) * BigInt(e.value[0] || 1) : e.value) + 'n');
      case 'RegExpLiteral': this.raw(`/${e.pattern}/${e.flags}`); this.regex = true; return undefined;
      case 'MetaProperty': return this.w(e.kind);
      case 'ParenthesisExpression': this.w('('); this.expr(e.expression, SEQUENCE); return this.w(')');
      case 'SequenceExpression': return this.list(e.expressions, (x) => this.expr(x, ASSIGN));
      case 'ArrayExpression': return this.lines('[', e.elements, ']', ',', (x) => x && this.argument(x), e.elements.length && !e.elements[e.elements.length - 1] ? ', ' : '');
      case 'ObjectExpression': return this.lines('{', e.properties, '}', ',', (p) => this.property(p));
      case 'TemplateLiteral': this.w('`'); (e.types || e.expressions).forEach((x, i) => { this.raw(e.quasis[i].raw); this.w('${'); if (e.types) this.type(x); else this.expr(x, SEQUENCE); this.w('}'); }); this.raw(e.quasis[e.quasis.length - 1].raw); return this.w('`');
      case 'TaggedTemplateExpression': this.callee(e.tag); this.opt(e.typeParameters); return this.expr(e.template);
      case 'UnaryExpression': {
        this.w(e.operator);
        const { argument: a } = e;
        if (/[a-z]/.test(e.operator) || (/[+-]/.test(e.operator) && ((a.type === 'UnaryExpression' && a.operator === e.operator) || (a.type === 'UpdateExpression' && a.prefix && a.operator[0] === e.operator)))) this.w(' ');
        return this.expr(a, UNARY);
      }
      case 'UpdateExpression': if (e.prefix) this.w(e.operator); this.expr(e.argument, e.prefix ? UNARY : CALL); if (!e.prefix) this.w(e.operator); return;
      case 'AwaitExpression': this.w('await '); return this.expr(e.argument, UNARY);
      case 'YieldExpression': this.w(e.delegate ? 'yield*' : 'yield'); if (e.argument) { this.w(' '); this.expr(e.argument, ASSIGN); } return;
      case 'BinaryExpression': {
        const p = BINARY + LEVEL[e.operator], mixed = (x) => (x.type === 'BinaryExpression' && (e.operator === '??' ? x.operator === '||' || x.operator === '&&' : (e.operator === '||' || e.operator === '&&') && x.operator === '??') ? PRIMARY : 0);
        this.expr(e.left, Math.max(e.operator === '**' ? UPDATE : p, mixed(e.left)));
        this.w(` ${e.operator} `);
        return this.expr(e.right, Math.max(e.operator === '**' ? p : p + 1, mixed(e.right)));
      }
      case 'AssignmentExpression':
        if (/Pattern$|^Identifier$/.test(e.left.type)) this.pattern(e.left); else this.expr(e.left, CALL);
        this.w(` ${e.operator} `);
        return this.expr(e.right, ASSIGN);
      case 'ConditionalExpression': this.expr(e.test, BINARY); this.w(' ? '); this.expr(e.consequent, ASSIGN); this.w(' : '); return this.expr(e.alternate, ASSIGN);
      case 'MemberExpression': this.object(e.object); return this.access(e.property);
      case 'SuperPropExpression': this.w('super'); return this.access(e.property);
      case 'OptionalChainingExpression': return this.optional(e);
      case 'CallExpression': this.callee(e.callee); this.opt(e.typeArguments); return this.args(e.arguments);
      case 'NewExpression': return this.made(e, !this.compact || e.typeArguments);
      case 'FunctionExpression': return this.func(e, e.identifier);
      case 'ClassExpression': return this.klass(e);
      case 'ArrowFunctionExpression': {
        if (e.async) this.w('async ');
        const [only] = e.params;
        if (this.compact && e.params.length === 1 && !e.typeParameters && !e.returnType && only.type === 'Identifier' && !only.typeAnnotation && !only.optional) { this.expr(only); this.w('=>'); return this.arrow(e); }
        if (e.typeParameters && e.typeParameters.parameters.length === 1) { this.w('<'); this.type(e.typeParameters.parameters[0]); this.w(',>'); } else this.opt(e.typeParameters);     // (.tsx files need the comma)
        this.w('(');
        this.list(e.params, (p) => this.param(p));
        this.w(')');
        if (e.returnType) this.annotation(e.returnType);
        this.w(e.returnType ? ' =>' : '=>');
        return this.arrow(e);
      }
      case 'TsAsExpression': case 'TsSatisfiesExpression': this.expr(e.expression, BINARY + 8); this.w(e.type === 'TsAsExpression' ? ' as ' : ' satisfies '); return this.type(e.typeAnnotation);
      case 'TsConstAssertion': this.expr(e.expression, BINARY + 8); return this.w(' as const');
      case 'TsNonNullExpression': this.expr(e.expression, CALL); return this.w('!');
      case 'TsTypeAssertion': this.w('<'); this.type(e.typeAnnotation); this.w('>'); return this.expr(e.expression, UNARY);
      case 'TsInstantiation': this.expr(e.expression, CALL); return this.opt(e.typeArguments);
      case 'Computed': return this.access(e);
      default: if (e.type.startsWith('JSX')) return this.jsx(e); throw new TypeError(`\`print\`: ${e.type} is not an expression`);
    }
  }
  // new A(...): all: with its () when there's nothing in them
  made(e, all) {
    this.w('new ');
    const wrap = calls(e.callee) || level(e.callee) < CALL;
    if (wrap) this.w('(');
    this.expr(e.callee, SEQUENCE);
    if (wrap) this.w(')');
    this.opt(e.typeArguments);
    if (e.arguments && (all || e.arguments.length)) this.args(e.arguments);
  }
  arrow({ body }) {
    if (body.type === 'BlockStatement' || body.type === 'FunctionBody') return this.block(body);
    const wrap = begins(body, true);
    if (wrap) this.w('(');
    this.depth++;
    this.expr(body, ASSIGN);
    this.depth--;
    if (wrap) this.w(')');
  }
  digits({ raw, value }) {
    if (typeof raw === 'string' && !/^0[bo]/i.test(raw)) return raw.replace(/_/g, '');
    return value === null ? '1e999' : value < 0 || Object.is(value, -0) ? `-${-value}` : String(value);
  }
  // what something is taken from or called on
  object(o, chain) {
    // (a?.b).c isn't a?.b.c
    const wrap = o.type === 'NewExpression' ? !o.arguments : o.type === 'OptionalChainingExpression' && !chain;
    if (wrap) this.w('(');
    if (o.type === 'NewExpression' && !wrap) { this.mark(o); this.made(o, true); } else this.expr(o, wrap ? SEQUENCE : CALL);
    if (wrap) this.w(')');
    if (o.type === 'NumericLiteral' && /^\d+$/.test(this.digits(o))) this.w('.');       // 5..x
  }
  callee(c, chain) { this.object(c, chain); }
  access(p) {
    if (p.type === 'Computed') { this.mark(p); this.w('['); this.expr(p.expression, SEQUENCE); this.w(']'); } else { this.w('.'); this.expr(p); }
  }
  optional(e) {
    const { base } = e, dot = e.optional !== undefined ? e.optional : !!e.questionDotToken;
    if (base.type === 'MemberExpression') {
      this.object(base.object, true);
      if (!dot) return this.access(base.property);
      this.w('?.');
      if (base.property.type === 'Computed') this.access(base.property); else this.expr(base.property);
      return;
    }
    this.callee(base.callee, true);
    if (dot) this.w('?.');
    this.opt(base.typeArguments);
    this.args(base.arguments);
  }
  argument(a) { if (a.spread) this.w('...'); this.expr(a.expression, ASSIGN); }
  args(list) { this.w('('); this.list(list, (a) => this.argument(a)); this.w(')'); }
  property(p) {
    this.mark(p);
    switch (p.type) {
      case 'Identifier': return this.w(p.value);
      case 'SpreadElement': this.w('...'); return this.expr(p.arguments, ASSIGN);
      case 'KeyValueProperty': this.key(p.key); this.w(': '); return this.expr(p.value, ASSIGN);
      case 'AssignmentProperty': this.expr(p.key); this.w(' = '); return this.expr(p.value, ASSIGN);
      case 'GetterProperty': case 'SetterProperty': {
        const get = p.type === 'GetterProperty', f = p.function || { params: get ? [] : [p.param], returnType: p.typeAnnotation, body: p.body };
        this.w(get ? 'get ' : 'set ');
        this.key(p.key);
        this.w(' ');
        return this.rest(f, get ? ' ' : '');
      }
      case 'MethodProperty': this.w(`${p.async ? 'async ' : ''}${p.generator ? '*' : ''}`); this.key(p.key); this.w(' '); return this.rest(p, ' ');
      default: throw new TypeError(`\`print\`: ${p.type} is not a property`);
    }
  }

  // ---- types
  opt(t) { if (t) this.type(t); }
  annotation(a, definite) { this.w(definite ? '!: ' : ': '); this.mark(a); this.type(a.typeAnnotation || a); }
  members(list) { this.lines('{', list, '}', ';', (m) => this.typeMember(m), this.compact ? '' : ';', true); }
  typeMember(m) {
    this.mark(m);
    const params = (list) => { this.w('('); this.list(list, (p) => this.pattern(p)); this.w(')'); };
    const key = () => { if (m.computed) { this.w('['); this.expr(m.key, ASSIGN); this.w(']'); } else this.expr(m.key); if (m.optional) this.w('?'); };
    if (m.readonly) this.w('readonly ');
    switch (m.type) {
      case 'TsPropertySignature': key(); return m.typeAnnotation && this.annotation(m.typeAnnotation);
      case 'TsMethodSignature': key(); this.opt(m.typeParams); params(m.params); return m.typeAnn && this.annotation(m.typeAnn);
      case 'TsGetterSignature': this.w('get '); key(); this.w('()'); return m.typeAnnotation && this.annotation(m.typeAnnotation);
      case 'TsSetterSignature': this.w('set '); key(); return params([m.param]);
      case 'TsCallSignatureDeclaration': this.opt(m.typeParams); params(m.params); if (m.typeAnnotation) this.w(' '); return m.typeAnnotation && this.annotation(m.typeAnnotation);
      case 'TsConstructSignatureDeclaration': this.w(m.typeParams ? 'new ' : 'new'); this.opt(m.typeParams); params(m.params); return m.typeAnnotation && this.annotation(m.typeAnnotation);
      case 'TsIndexSignature': this.w('['); this.list(m.params, (p) => this.pattern(p)); this.w(']'); if (m.typeAnnotation) this.annotation(m.typeAnnotation); return;
      default: throw new TypeError(`\`print\`: ${m.type} is not a member of a type`);
    }
  }
  // t, in parentheses where it stands for less than what is around it
  inner(t, ...loose) { const wrap = loose.includes(t.type); if (wrap) this.w('('); this.type(t); if (wrap) this.w(')'); }
  type(t) {
    this.mark(t);
    const FN = ['TsFunctionType', 'TsConstructorType', 'TsConditionalType'];
    switch (t.type) {
      case 'Identifier': return this.w(t.value);
      case 'TsTypeAnnotation': return this.type(t.typeAnnotation);
      case 'TsKeywordType': return this.w(t.kind);
      case 'TsThisType': return this.w('this');
      case 'TsTypeReference': this.type(t.typeName); return this.opt(t.typeParams);
      case 'TsExpressionWithTypeArguments': this.expr(t.expression, CALL); return this.opt(t.typeArguments);
      case 'TsQualifiedName': this.type(t.left); this.w('.'); return this.expr(t.right);
      case 'TsTypeParameterInstantiation': this.w('<'); this.list(t.params, (x) => this.type(x)); return this.w('>');
      case 'TsTypeParameterDeclaration': this.w('<'); this.list(t.parameters, (x) => this.type(x)); return this.w('>');
      case 'TsTypeParameter':
        this.w(`${t.const ? 'const ' : ''}${t.in ? 'in ' : ''}${t.out ? 'out ' : ''}`);
        this.expr(t.name);
        if (t.constraint) { this.w(' extends '); this.type(t.constraint); }
        if (t.default) { this.w(' = '); this.type(t.default); }
        return;
      case 'TsArrayType': this.inner(t.elemType, ...FN, 'TsUnionType', 'TsIntersectionType', 'TsTypeOperator', 'TsInferType', 'TsTypeQuery' === t.elemType.type && t.elemType.typeArguments ? 'TsTypeQuery' : ''); return this.w('[]');
      case 'TsIndexedAccessType': this.inner(t.objectType, ...FN, 'TsUnionType', 'TsIntersectionType', 'TsTypeOperator', 'TsInferType'); this.w('['); this.type(t.indexType); return this.w(']');
      case 'TsUnionType': return t.types.forEach((x, i) => { if (i) this.w(' | '); this.inner(x, ...FN); });
      case 'TsIntersectionType': return t.types.forEach((x, i) => { if (i) this.w(' & '); this.inner(x, ...FN, 'TsUnionType'); });
      case 'TsTypeOperator': this.w(t.op + ' '); return this.inner(t.typeAnnotation, ...FN, 'TsUnionType', 'TsIntersectionType');
      case 'TsParenthesizedType': this.w('('); this.type(t.typeAnnotation); return this.w(')');
      case 'TsLiteralType': return this.expr(t.literal, SEQUENCE);
      case 'TsTypeQuery': this.w('typeof '); this.type(t.exprName); return this.opt(t.typeArguments);
      case 'TsImportType':
        this.w('import(');
        this.expr(t.argument);
        if (t.attributes) { this.w(', '); this.expr(t.attributes); }
        this.w(')');
        if (t.qualifier) { this.w('.'); this.type(t.qualifier); }
        return this.opt(t.typeArguments);
      case 'TsTypeLiteral': return this.members(t.members);
      case 'TsFunctionType': case 'TsConstructorType':
        if (t.type === 'TsConstructorType') this.w(`${t.isAbstract ? 'abstract ' : ''}new${t.typeParams ? ' ' : ''}`);
        this.opt(t.typeParams);
        this.w('(');
        this.list(t.params, (p) => this.pattern(p));
        this.w(') => ');
        return this.type(t.typeAnnotation);
      case 'TsTypePredicate': if (t.asserts) this.w('asserts '); this.type(t.paramName); if (t.typeAnnotation) { this.w(' is '); this.type(t.typeAnnotation); } return;
      case 'TsConditionalType': this.inner(t.checkType, ...FN); this.w(' extends '); this.inner(t.extendsType, 'TsConditionalType'); this.w(' ? '); this.type(t.trueType); this.w(' : '); return this.type(t.falseType);
      case 'TsInferType': this.w('infer '); return this.type(t.typeParam);
      case 'TsTupleType': this.w('['); this.list(t.elemTypes, (x) => { this.mark(x); if (x.label) { this.pattern(x.label); this.w(': '); } this.type(x.ty); }); return this.w(']');
      case 'TsRestType': this.w('...'); return this.type(t.typeAnnotation);
      case 'TsOptionalType': this.inner(t.typeAnnotation, ...FN, 'TsUnionType', 'TsIntersectionType', 'TsTypeOperator'); return this.w('?');
      case 'TsMappedType': {
        const sign = (s, word) => s === true ? word : s ? s + word : '';
        this.w('{');
        this.depth++;
        this.line();
        if (t.readonly) this.w(sign(t.readonly, 'readonly') + ' ');
        this.w('[');
        this.expr(t.typeParam.name);
        this.w(' in ');
        this.type(t.typeParam.constraint);
        if (t.nameType) { this.w(' as '); this.type(t.nameType); }
        this.w(']' + sign(t.optional, '?'));
        if (t.typeAnnotation) { this.w(': '); this.type(t.typeAnnotation); }
        this.end();
        this.depth--;
        this.line();
        return this.w('}');
      }
      default: throw new TypeError(`\`print\`: ${t.type} is not a type`);
    }
  }

  // ---- JSX
  jsx(e) {
    const text = (s) => s.replace(/[&<>{}]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '{': '&#123;', '}': '&#125;' })[c]);
    switch (e.type) {
      case 'JSXElement': {
        const o = e.opening;
        this.mark(o);
        this.w('<');
        this.expr(o.name);
        this.opt(o.typeArguments);
        for (const a of o.attributes) {
          this.w(' ');
          if (a.type === 'SpreadElement') { this.w('{...'); this.expr(a.arguments, ASSIGN); this.w('}'); continue; }
          this.mark(a);
          this.expr(a.name);
          if (!a.value) continue;
          this.w('=');
          if (a.value.type === 'StringLiteral') { this.mark(a.value); this.raw(typeof a.value.raw === 'string' ? a.value.raw : `"${a.value.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`); } else this.expr(a.value);
        }
        if (o.selfClosing) return this.w('/>');
        this.w('>');
        e.children.forEach((c) => this.expr(c));
        this.w('</');
        this.expr((e.closing || o).name);
        return this.w('>');
      }
      case 'JSXFragment': this.w('<>'); e.children.forEach((c) => this.expr(c)); return this.w('</>');
      case 'JSXText': return this.raw(typeof e.raw === 'string' ? e.raw : text(e.value));
      case 'JSXExpressionContainer': this.w('{'); this.expr(e.expression, SEQUENCE); return this.w('}');
      case 'JSXSpreadChild': this.w('{...'); this.expr(e.expression, SEQUENCE); return this.w('}');
      case 'JSXEmptyExpression': return undefined;
      case 'JSXMemberExpression': this.expr(e.object); this.w('.'); return this.expr(e.property);
      case 'JSXNamespacedName': this.expr(e.namespace); this.w(':'); return this.expr(e.name);
      default: throw new TypeError(`\`print\`: ${e.type} is not known`);
    }
  }
}
// The same without the space: a space only where two words, or two signs, would become one.
const wordy = (c) => c > 127 || c === 36 || c === 92 || c === 95 || (c > 47 && c < 58) || (c > 64 && c < 91) || (c > 96 && c < 123);
class Compact extends Printer {
  constructor() { super(); this.compact = true; this.space = this.semi = this.force = this.regex = false; this.from = 0; }
  line() {}
  gap() { this.force = true; }
  end() { this.semi = true; }                      // (not needed before a })
  mark(n) { if (!this.from && n && n.span && n.span.start > 0) this.from = n.span.start; }
  put(s) {
    if (this.semi) { if (s[0] !== '}') this.out += ';'; } else if (this.force) this.out += ' ';
    else if (this.space) {
      const a = this.out.charCodeAt(this.out.length - 1), b = s.charCodeAt(0);
      if (((wordy(a) || this.regex) && wordy(b)) || (a === b && (a === 43 || a === 45 || a === 47)) || (a === 60 && b === 33) || (a === 33 && b === 61)) this.out += ' ';      // + - / <! !=
    }
    this.semi = this.force = this.space = this.regex = false;
    if (this.from) { this.marks.push(this.out.length, this.from); this.from = 0; }
    this.out += s;
  }
  raw(s) { if (s) this.put(s); }
  w(s) {
    if (!s.includes(' ')) { if (s) this.put(s); return; }
    s.split(' ').forEach((x, i) => { if (i) this.space = true; if (x) this.put(x); });
  }
  program(p) { super.program(p); if (this.semi) this.out += ';'; return this.out; }
  statement(s) {
    const { expression: e } = s;
    if (s.type !== 'ExpressionStatement' || e.type !== 'StringLiteral') return super.statement(s);
    this.mark(s);
    this.raw(typeof e.raw === 'string' && e.raw.includes('\\') ? e.raw : quoted(e.value));                 // (a directive with escapes isn't one without)
    this.end();
  }
  expr(e, least) {
    if (e.type === 'StringLiteral') { this.mark(e); this.raw(quoted(e.value)); } else super.expr(e, least);
  }
  digits({ value }) { return short(value); }
}
function short(n) {
  if (n === null) return '1e999';
  if (n < 0 || Object.is(n, -0)) return '-' + short(-n);
  let s = String(n).replace(/^0\./, '.').replace('e+', 'e');
  const zeros = /^(\d*[1-9])(0{3,})$/.exec(s), small = /^\.(0{2,})(\d+)$/.exec(s);
  if (zeros) s = `${zeros[1]}e${zeros[2].length}`; else if (small) s = `${small[2]}e-${small[1].length + small[2].length}`;
  const hex = Number.isInteger(n) ? '0x' + n.toString(16) : s;
  return hex.length < s.length ? hex : s;
}

// if (a) if (b) c; else d: whose else is it?
function dangling(s) {
  for (;;) {
    if (s.type === 'IfStatement') { if (!s.alternate) return true; s = s.alternate; } else if (/^(While|For|ForIn|ForOf|Labeled|With)Statement$/.test(s.type)) s = s.body; else return false;
  }
}
function first(e) { for (;;) { const n = e.expressions ? e.expressions[0] : e.type === 'TemplateLiteral' ? null : e.left || e.test || e.object || e.callee || e.tag || e.base || (e.type === 'UpdateExpression' && !e.prefix && e.argument) || (/^Ts/.test(e.type) && e.expression); if (!n) return e; e = n; } }
function hasIn(x) {                                // in the head of a for: an `in` that would be the loop's
  if (!x || typeof x !== 'object') return false;
  if (Array.isArray(x)) return x.some(hasIn);
  if (x.type === 'BinaryExpression' && x.operator === 'in') return true;
  if (['ParenthesisExpression', 'ArrayExpression', 'ObjectExpression', 'FunctionExpression', 'ClassExpression', 'TemplateLiteral', 'CallExpression', 'Computed'].includes(x.type)) return false;
  if (x.type === 'ConditionalExpression') return hasIn(x.test) || hasIn(x.alternate);
  if (x.type === 'ArrowFunctionExpression') return x.body.type !== 'FunctionBody' && x.body.type !== 'BlockStatement' && hasIn(x.body);
  return Object.values(x).some(hasIn);
}

// ---- source maps
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function vlq(n) { let v = n < 0 ? (-n << 1) | 1 : n << 1, s = ''; do { const d = v & 31; v >>>= 5; s += DIGITS[v ? d | 32 : d]; } while (v); return s; }
// marks: [place in out, byte in src from 1 ...]
function mappings(marks, out, src) {
  const lines = [0], bytes = /[^\x00-\x7f]/.test(src) ? Buffer.from(src) : null, buffer = bytes || src, at = (i) => bytes ? bytes[i] : src.charCodeAt(i);
  for (let i = 0; i < buffer.length; i++) if (at(i) === 10) lines.push(i + 1);
  let s = '', o = 0, start = 0, before = 0, line = 0, column = 0, fresh = true, last = -1;
  for (let k = 0; k < marks.length; k += 2) {
    const place = marks[k], from = marks[k + 1] - 1;
    if (place === last || from > buffer.length) continue;
    last = place;
    for (; o < place; o++) if (out.charCodeAt(o) === 10) { s += ';'; start = o + 1; before = 0; fresh = true; }
    let a = 0, b = lines.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (lines[m] <= from) a = m; else b = m - 1; }
    const c = bytes ? bytes.toString('utf8', lines[a], from).length : from - lines[a];
    s += (fresh ? '' : ',') + vlq(place - start - before) + 'A' + vlq(a - line) + vlq(c - column);
    fresh = false;
    before = place - start; line = a; column = c;
  }
  return s;
}

// Two steps as one: outer, the mappings from the last text to the one between, with those of inner, from there to the source.
function through(outer, inner) {
  const steps = lines(inner);
  let line = 0, column = 0, name = 0;
  return lines(outer).map((l) => {
    let before = 0, last = '';
    return l.map(([place, , a, c, n]) => {
      const row = steps[a] || [];
      let i = 0, j = row.length;
      while (i < j) { const m = (i + j) >> 1; if (row[m][0] <= c) i = m + 1; else j = m; }
      if (!i) return '';
      const [, , x, y] = row[i - 1], s = `A${vlq(x - line)}${vlq(y - column)}${n === undefined ? '' : vlq(n - name)}`, same = `${x}:${y}`;
      if (same === last && n === undefined) return '';                  // (nothing new)
      last = same;
      const at = vlq(place - before);
      before = place; line = x; column = y;
      if (n !== undefined) name = n;
      return at + s;
    }).filter(Boolean).join(',');
  }).join(';');
}
// For each line [column, source, line, column, name?] ...
function lines(text) {
  let source = 0, line = 0, column = 0, name = 0;
  return text.split(';').map((l) => {
    let place = 0;
    return l.split(',').filter(Boolean).map((s) => {
      const n = [];
      for (let i = 0, v = 0, by = 0; i < s.length; i++) { const d = DIGITS.indexOf(s[i]); v |= (d & 31) << by; by += 5; if (d < 32) { n.push(v & 1 ? -(v >> 1) : v >> 1); v = by = 0; } }
      place += n[0];
      return n.length < 4 ? null : [place, source += n[1], line += n[2], column += n[3], n.length > 4 ? name += n[4] : undefined];
    }).filter(Boolean);
  });
}

// The program as source; with a map's `mappings`, when src, which it was read from, is given.
function print(program, src, compact) {
  if (!program || (program.type !== 'Module' && program.type !== 'Script')) throw new TypeError('`print` takes a Module or a Script');
  const p = compact ? new Compact() : new Printer(), code = p.program(program);
  return { code, mappings: src === undefined ? null : mappings(p.marks, code, src) };
}

module.exports = { print, through, lines, vlq, Printer };
