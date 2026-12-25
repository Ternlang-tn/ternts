'use strict';
// `module.lazy`: a CommonJS module that loads what it imports when it's first used. Made from what ternts wrote:
// const y_1 = require("y") becomes a function y_1, and each y_1 a call of it.
const { parse } = require('./ast.cjs');
const { Edits } = require('./edits.cjs');

// the X of const X = require("x"), also inside __importDefault(...) or __importStar(...): what it loads; or null
function loads(s) {
  if (s.type !== 'VariableDeclaration' || s.declarations.length !== 1) return null;
  const [{ id, init }] = s.declarations;
  if (id.type !== 'Identifier' || !init) return null;
  let e = init;
  if (e.type === 'CallExpression' && /^__import(Default|Star)$/.test(e.callee.value) && e.arguments.length === 1) e = e.arguments[0].expression;
  return e.type === 'CallExpression' && e.callee.value === 'require' && e.callee.ctxt === 1 && e.arguments.length === 1 && e.arguments[0].expression.type === 'StringLiteral' ? e.arguments[0].expression.value : null;
}

// src: a CommonJS module; is: (what is imported) => may it wait?; own: names that the source itself gave to a require().
function lazy(src, mappings, is, own, jsx) {
  const tree = parse(src, { syntax: 'ecmascript', jsx, decorators: true }, false), m = new Edits(src), names = new Set();
  for (const s of tree.body) {
    const from = loads(s);
    if (from === null || !is(from)) continue;
    const [{ id, init }] = s.declarations, name = id.value;
    if (own.has(name)) continue;
    names.add(name);
    m.cut(m.start(s), m.start(init), `function ${name}() { const data = `);
    m.cut(m.end(init), m.end(s), `; ${name} = function () { return data; }; return data; }`);
    init.lazy = true;
  }
  const visit = (n) => {
    if (Array.isArray(n)) { for (const x of n) if (x && typeof x === 'object') visit(x); return; }
    if (n.lazy) return;
    if (n.type === 'Identifier') { if (n.ctxt === 2 && names.has(n.value)) m.put(n, '', '()'); return; }
    if (n.type === 'VariableDeclarator' && n.init && n.init.lazy) return;
    if (n.type === 'ObjectExpression') for (const p of n.properties) if (p.type === 'Identifier' && p.ctxt === 2 && names.has(p.value)) m.put(p, `${p.value}: `, '');
    for (const k in n) if (k !== 'span' && n[k] !== null && typeof n[k] === 'object') visit(n[k]);
  };
  // exports.a = a_1.default; would load it at once
  for (const { type, expression: e } of names.size ? tree.body : []) {
    if (type !== 'ExpressionStatement' || e.type !== 'AssignmentExpression' || e.operator !== '=' || e.left.type !== 'MemberExpression' || e.left.object.value !== 'exports' || e.left.property.type !== 'Identifier') continue;
    const of = e.right.type === 'MemberExpression' ? e.right.object : e.right;
    if (of.type !== 'Identifier' || of.ctxt !== 2 || !names.has(of.value)) continue;
    m.cut(m.start(e), m.start(e.right), `Object.defineProperty(exports, ${JSON.stringify(e.left.property.value)}, { enumerable: true, get: function () { return `);
    m.cut(m.end(e.right), m.end(e.right) + 1, '; } });');
  }
  if (names.size) visit(tree.body);
  m.ready();
  m.render(0, src.length);
  return { code: m.out, mappings: mappings === null ? null : m.mappings(mappings) };
}

module.exports = { lazy };
