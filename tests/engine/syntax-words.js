// The words and the place Node gives for a text that is no program, and for imports that find nothing.
const vm = require('vm'), fs = require('fs'), os = require('os'), path = require('path');
const texts = [
  "let a = ;", "let a = 1 2;", "foo bar;", "let x = 'abc", "`abc", "f(1, 2", "f(1 2)", "[1, 2", "({a: 1", "{ let a", "function f( {", "}",
  "let a; let a;", "const a = 1; const a = 2", "var a; let a", "let a; var a", "function f(a){ let a }", "return 5 +", "if (x", "if x", "for (;;",
  "while", "x = {a b}", "x = {a:}", "class A { foo }}", "class A { foo( }", "class { }", "new", "1 = 2", "a + b = c", "++1", "x++ ++", "break;",
  "continue;", "for(;;){ break q }", "await x", "async function f(){ function g(){ await x } }", "function f(){ await x }", "yield 1",
  "'use strict'; yield 1", "'use strict'; with(a){}", "'use strict'; 010", "'use strict'; eval = 1", "'use strict'; arguments = 1",
  "import x from 'y'", "export const a = 1", "super()", "({a(){super()}})", "switch(a){ foo }", "switch(a){ default: default: }", "/(/", "let [a",
  "let {a", "let {a:}", "({a=1})", "({a:1} = 1)", "(a,b) => {", "(a+b) => 1", "(a, 1) => 1", "a => {}()", "'use strict'; function f(a,a){}",
  "(a,a)=>1", "label: label: 1", "@foo", "#a", "this.#a", "class A { #a; #a }", "class A { constructor(){} constructor(){} }",
  "class A extends B { constructor(){ super() } foo(){ super() } }", "a?.b = 1", "a ?? b || c", "let let = 1", "enum", "x = 08n", "1a", "0x", "1__0",
  "'\\u{110000}'", "'\\x4'", "\"abc\ndef\"", "let a = 1;\nlet b = 2;\n  foo bar baz", "var a = {\n  b: 1,\n  c: 2\n  d: 3\n}", "if (1) { else }",
  "else", "case 1:", "a.1", "a..b", "...a", "f(...)", "[...]", "async (x) => { for await (x in y); }", "do x while(1) y; do", "throw\n1", "var 1a",
  "var if", "let x = if", "x = function", "get x(){}", "class A { get }}", "class A { static { await 1 } }", "a ? b", "a ? b : ", "(", "()", "( )=",
  "() + 1", ")", "]", "let x = (1, )", "typeof", "in", "x in", "for (let x of a, b);", "for (let x = 1 of a);", "for (let of a);",
  "export default 1", "import('a'", "import(", "debugger x", "=>", "a => ", "async a => { yield 1; }", "function* g(){ yield\n* 2 }",
  "function* g(a = yield){}", "$ $", "a\n.b c", "0b2", "0o8", "''''", "a = {get b(c){}}", "a = {set b(){}}", "if (1) let a",
  "if (1) function f(){} else class A {}", "while(1) function f(){}", "'use strict'; if (1) function f(){}", "const {a}; ", "let {a}, b;",
  "x = {__proto__:1, __proto__:2}", "</b>", "<div>", "a <!-- b\n c d", "type A = 1", "interface A {}", "let a: number = 1", "private x",
  "function f(a: b){}", "(function(a: b){})", "(a: b) => 1", "class A{ m(a: b){} }", "({m(a: b){}})", "function f(a b){}", "(a b) => 1",
  "async (a b) => 1", "f(a b)", "new F(a b)", "function f(a: b, c){}", "export function f(a: b){}", "function f(a) { return (a ? b : c d) }",
  "function f(a", "function f(", "async function f(a: b){}", "[a b]", "{a b}", "({a:1 b:2})", "x = y z", "if (a b) c", "return",
  "for (let i = 0; i < 3; i++ {}", "for (a b) c", "while (a", "const x = await y", "const {a, b = c", "import {a b} from 'x'", "'abc\\u{110000}'",
  "`${a", "`${", "a.b.", "a.b.;", "a[", "a[1", "a[1;", "x = {", "x = {a", "x = {a,", "x = {a:", "x = {a:1", "x = {a:1,", "x = [1,", "f(", "f(1",
  "f(1,", "f(1,;", "f(1;", "(1", "(1,", "(1;", "(a, b", "!", "-", "a +", "a + ;", "a +)", "var", "var a =", "var a,", "const", "const a =", "class",
  "class A", "class A {", "class A { m", "class A { m(", "class A { m() {", "class A extends", "function", "function f", "function* ",
  "async function", "try", "try {", "try { } catch", "try { } catch (", "try { } catch (e", "try {} catch (e) ", "try {} finally", "switch",
  "switch (a) {", "switch (a) { case", "switch (a) { case 1", "throw", "throw;", "if (a) else b", "do {} while", "do {}", "with (a", "new.", "new.x",
  "import", "import a", "import 'a", "export", "super", "super.x", "this = 1", "null = 1", "1++", "a => { } => b", "()=>{}=>1",
  "async () => { await }", "async () => await", "function f() { yield x }", "*a", "a b c", "0a", "0b", "0b12", "1e", "1e+", "1.e", "1.2.3", "1..x.",
  "\\u0041b c", "//x\n#!y", "/*", "/* a", "<!--x\nfoo bar", "a-->b c", "\ud83d\ude00", "a = \ud83d\ude00", "'\n'", "\"\r\"", "/a/i i", "/*/", "/+/",
  "/a**/", "/a)/", "x = /(/ + 1", "a = b\nc d", "a\n++\nb c", "for(const a of b) let c", "for (var i, j of x);", "for (var i = 1 of x);",
  "for (let i = 1 in x);", "for (let i, j in x);", "for (1 of x);", "for ({a:1} of x);", "for (const [a] ;;);", "label: let x",
  "a: { b: { break c } }", "a: { continue a }", "while(1) { function f(){ break } }", "let [a, a] = b", "let a, a", "const {a, b: a} = c",
  "try{}catch(e){let e}", "try{}catch({e}){var e}", "switch(1){case 1: let a; case 2: let a}", "{function a(){} let a}", "{function a(){} var a}",
  "{let a; {var a}}", "function f(){let a; var a}", "function f(a){'use strict'; var public}", "function f(a=1){'use strict'}",
  "'use strict'; function eval(){}", "'use strict'; let static", "'use strict'; implements", "'use strict'; a = {eval} = 1",
  "'use strict'; ({eval} = 1)", "'use strict'; 09", "'use strict'; if(1) function f(){}", "'use strict'; label: function f(){}",
  "'use strict'; yield", "'use strict'; interface = 1", "'use strict'; eval++", "'use strict'; (eval) = 1", "'use strict'; try{}catch(eval){}",
  "'use strict'; eval=>1", "class A { constructor(){} get constructor(){} }", "class A { get constructor(){} }", "class A { async constructor(){} }",
  "class A { *constructor(){} }", "class A { constructor = 1 }", "class A { static prototype(){} }", "class A { static prototype = 1 }",
  "class A { m(){ this.#b } }", "class A { x = arguments }", "class A { static { return } }", "class A { static { arguments } }",
  "class A { static { var a; let a } }", "class A { a b }", "class A { a = 1 b = 2 }", "class A { 'constructor'(){} constructor(){} }",
  "class A { constructor(){ super() } }", "class A extends B { x = super() }", "class A { get a(b){} }", "class A { set a(){} }",
  "class A { set a(b, c){} }", "class A { set a(...b){} }", "#a in b", "class A { #a; m(){ 1 + #a in x } }", "new a?.b", "a?.b++", "delete a?.b c",
  "a ?? b && c", "a && b ?? c", "a || b ?? c", "(a || b) ?? c d", "await a ** 2", "(-1) ** 2 3", "[a, ...b, c] = d", "[...a, ] = b",
  "({...{a}} = b)", "({...a, b} = c)", "[a + 1] = b", "[f()] = b", "[(a = 1)] = b", "[({a})] = b", "({a}) = b", "({(a)} = b)", "({a: (b.c)} = d e)",
  "({a, b}) => 1 2", "((a)) => 1", "((a), b) => 1", "([(a)]) => 1", "(a, ...b, c) => 1", "(...a)", "(...a, ) => 1", "(a, )", "(a = 1) 2",
  "({a = 1}, 2)", "({a = 1}).x", "f({a = 1})", "async ({a = 1})", "async (a, a) => 1", "async x \n => 1", "(x) \n => 1", "a \n => 1", "a => {}.x",
  "a => {} + 1", "a => {} \n + 1 2", "async function f(await){}", "async function f(){ var await }", "function* g(yield){}",
  "function* g(){ var yield }", "function* g(){ function yield(){} }", "function* g(){ (yield) => 1 }", "function* g(){ yield\nyield x y }",
  "async function* f(){ yield await x y }", "for await (a of b);", "async () => { for await (a of b) c d }",
  "async () => { for await (let a = 1 of b); }", "let async\nfunction f(){} x y", "var enum", "x.enum y", "x = {enum}", "x = {if}", "x = {await} y",
  "x = {get", "x = {get a", "x = {get a}", "x = {get a: 1}", "x = {async a}", "x = {async *a}", "x = {*a}", "x = {*a: 1}", "x = {'a'}", "x = {1}",
  "x = {a.b}", "x = {__proto__: 1, '__proto__': 2}", "x = {__proto__: 1, __proto__(){}, __proto__} y", "if", "else x", "case", "default", "default:",
  "finally {}", "catch (e) {}", "void", "instanceof", "a instanceof", "extends B", "export {a}", "export default", "export * from 'a'",
  "import * as a from 'b'", "import a, b from 'c'", "import(...a)", "import()", "import('a', 'b', 'c')", "import.x", "var v\\u0061r x",
  "v\\u0061r x", "x = {\\u0061: 1} y", "\\u{61} b", "l\\u0065t\nx y", "'a' 'b'", "1 'a'", "a `b` c", "`a` 1", "`a` `b` c", "`${1}` 2", "`${1",
  "`${}`", "a`\\u` b", "() => {", "() => { return", "() => { return }}", "{{{", "}}}", "(((", "[[[", "({[", "([)]", "{(})",
  "function f() { if (a) { b() }", "foo(function() { a b })", "foo(function() { bar( })", "const f = (a, b => a", "a ? b c", "a ? b : c d",
  "a ? : b", "a ? b, c : d", "var a = 1 var b", "return 1; }", "\ta\tb", "a;;b c",
];
for (const s of texts) { try { new vm.Script(s, { filename: 'f.js' }); console.log(JSON.stringify(s), 'ok'); } catch (e) { console.log(JSON.stringify(s), e.name, e.message, JSON.stringify(e.stack.split('\n    at ')[0])); } }

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'words-'))), put = (o) => { for (const k in o) fs.writeFileSync(path.join(dir, k), o[k]); };
const tidy = (s) => String(s).split('\n    at ')[0].replaceAll(dir, 'DIR');
const tell = (name, e) => console.log(name, e.name, e.code, tidy(e.message), JSON.stringify(tidy(e.stack)), e.requireStack && tidy(e.requireStack.join()));
const no = (name, f) => { try { console.log(name, f()); } catch (e) { tell(name, e); } };
put({
  'bad.cjs': 'let a = 1;\n  let b = foo bar;\n', 'bad.mjs': 'let a = 1;\n\tlet b = foo bar;\n', 'bad.json': '{"a":}', 'deep.cjs': 'exports.f = () => {\n  let é = "ü", x = 1 2;\n};',
  'none.cjs': "require('./nothing')", 'by.cjs': "require('./none.cjs')", 'pkg.cjs': "require('@no/such/thing')", 'wants.cjs': 'exports.r = require;',
  'one.mjs': "import { nothing } from 'fs'; console.log('ran');", 'two.mjs': "import { a,\n  zz as b } from './has.mjs';", 'has.mjs': 'export const a = 1; export { a as c };', 'three.mjs': "import it from './has.mjs';",
  'four.mjs': "export { zz } from 'path';", 'five.mjs': "import { y, zz as q } from './c.cjs'; console.log(y, q);", 'c.cjs': 'exports.y = 1;', 'six.mjs': "import './gone.mjs';", 'seven.mjs': "import 'nopackage/sub';",
  'eight.mjs': "import { y, default as d } from './c.cjs'; import { readFileSync, default as fs } from 'fs'; import * as all from 'path'; console.log(y, d, readFileSync === fs.readFileSync, typeof all.join);",
  'nine.mjs': "export * from './has.mjs'; export { a as a } from './has.mjs'; export let q = 1, q2; export { q as q };", 'ten.mjs': 'let x; export { x, nowhere };', 'eleven.mjs': "import { createRequire } from 'module'; console.log(typeof createRequire);",
  'twelve.mjs': "import { rare } from './maybe.cjs'; console.log(rare);", 'maybe.cjs': 'if (process.pid < 0) exports.rare = 1;',
});
for (const f of ['bad.cjs', 'bad.mjs', 'bad.json', 'deep.cjs', 'none.cjs', 'by.cjs', 'pkg.cjs']) no(f, () => require(path.join(dir, f)));
no('resolve', () => require(path.join(dir, 'wants.cjs')).r.resolve('./x')); no('resolve in', () => require.resolve('./x', { paths: [dir] }));
for (const [a, b] of [['a', 'x y'], ['a', 'let a'], ['a', 'return 1 +'], ['...a, b', ''], ['a', "'use strict'; with (a) {}"]]) no('Function', () => typeof new Function(a, b));
for (const s of ['x y', 'return 1', 'let q; let q', 'new.target', 'await 1']) { no('eval', () => typeof eval(s)); no('eval, plain', () => typeof (0, eval)(s)); }
(async () => {
  for (const f of 'one two three four five six seven eight nine ten eleven twelve'.split(' ')) try { await import(path.join(dir, f + '.mjs')); console.log(f, 'ok'); } catch (e) { tell(f, e); }
  for (const id of ['fs', 'node:none', 'nopackage', './nowhere.js']) try { console.log(id, typeof (await import(id)).default); } catch (e) { console.log(id, e.code, e.message.replace(/'\/[^']*'/g, 'PATH')); }
  fs.rmSync(dir, { recursive: true });
})();
