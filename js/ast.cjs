'use strict';
// SWC's syntax tree, for parse() and print() of js/swc.cjs: source to tree here, and tree to source in print.cjs. The tree
// has the shape, the order of keys and the spans (bytes, from 1) of @swc/core 1.16; `ctxt` is filled in by
// scopes.cjs.
// It takes what a well-formed file may hold: of the mistakes only an engine or tsc would find, few are found here.

const { number } = require('./scopes.cjs');

const END = 0, NAME = 1, NUM = 2, BIG = 3, STR = 4, TPL = 5, PRIV = 6, OP = 7;
const ID_START = /[\p{ID_Start}$_]/u, ID_PART = /[\p{ID_Continue}$\u200c\u200d]/u;
const words = (s) => new Set(s.split(' '));
const RESERVED = words('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with');
const KEYWORD_TYPES = words('any unknown number object boolean bigint string symbol void undefined null never intrinsic');
const PRECEDENCE = { '??': 1, '||': 2, '&&': 3, '|': 4, '^': 5, '&': 6, '==': 7, '!=': 7, '===': 7, '!==': 7, '<': 8, '>': 8, '<=': 8, '>=': 8, in: 8, instanceof: 8, '<<': 9, '>>': 9, '>>>': 9, '+': 10, '-': 10, '*': 11, '/': 11, '%': 11, '**': 12 };
const ASSIGN = words('= += -= *= /= %= <<= >>= >>>= |= ^= &= **= &&= ||= ??=');
const OPS = {};            // the operators by their first character, longest first; those with > are put together where they're wanted
for (const op of '{ } ( ) [ ] ; , ~ : @ < <= << <<= = == === => ! != !== + ++ += - -- -= * ** *= **= / /= % %= & && &= &&= | || |= ||= ^ ^= ? ?. ?? ??= . ... >'.split(' ')) (OPS[op.charCodeAt(0)] ||= []).unshift(op);
for (const k in OPS) OPS[k].sort((a, b) => b.length - a.length);
const ENTITIES = {};      // a number is the next name's character; the names after it are the characters after that
let code = 0;
for (const w of `34 quot 38 amp apos 60 lt 62 gt 160 nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro
para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave
Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml
aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml
yacute thorn yuml 338 OElig oelig 352 Scaron scaron 376 Yuml 402 fnof 710 circ 732 tilde 913 Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa
Lambda Mu Nu Xi Omicron Pi Rho 931 Sigma Tau Upsilon Phi Chi Psi Omega 945 alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi
omicron pi rho sigmaf sigma tau upsilon phi chi psi omega 977 thetasym upsih 982 piv 8194 ensp emsp 8201 thinsp 8204 zwnj zwj lrm rlm 8211 ndash mdash
8216 lsquo rsquo sbquo 8220 ldquo rdquo bdquo 8224 dagger Dagger bull 8230 hellip 8240 permil 8242 prime Prime 8249 lsaquo rsaquo 8254 oline 8260
frasl 8364 euro 8465 image 8472 weierp 8476 real 8482 trade 8501 alefsym 8592 larr uarr rarr darr harr 8629 crarr 8656 lArr uArr rArr dArr hArr 8704
forall 8706 part exist 8709 empty 8711 nabla isin notin 8715 ni 8719 prod 8721 sum minus 8727 lowast 8730 radic 8733 prop infin 8736 ang 8743 and or
cap cup int 8756 there4 8764 sim 8773 cong 8776 asymp 8800 ne equiv 8804 le ge 8834 sub sup nsub 8838 sube supe 8853 oplus 8855 otimes 8869 perp 8901
sdot 8968 lceil rceil lfloor rfloor 9001 lang rang 9674 loz 9824 spades 9827 clubs 9829 hearts diams`.split(/\s/)) if (+w) code = +w; else ENTITIES[w] = code++;

class Fail { constructor(text, at) { this.text = text; this.at = at; } }

const isStart = (c) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c === 36 || c === 95;
const isPart = (c) => isStart(c) || (c >= 48 && c <= 57);
const isSpace = (c) => c === 32 || (c >= 9 && c <= 13) || c === 160 || c === 0xfeff || c === 0x2028 || c === 0x2029 || (c > 127 && /\s/.test(String.fromCharCode(c)));
const isBreak = (c) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;

class Parser {
  constructor(src, o) {
    Object.assign(this, { src, ts: o.ts, jsx: o.jsx, decorators: o.decorators, module: o.module, pos: 0, tok: END, val: '', start: 0, end: 0, last: 0, nl: false, escaped: false });
    Object.assign(this, { async: o.module || o.commonjs === undefined && o.module, gen: false, noIn: false, noCond: false, inTest: false, ambient: false, notArrow: new Set(), at: 0, esm: false });
    this.bytes = null;
    if (/[^\x00-\x7f]/.test(src)) {             // where each character is in the UTF-8 file
      const b = this.bytes = new Uint32Array(src.length + 1);
      for (let i = 0, n = 0; i < src.length; i++) {
        const c = src.charCodeAt(i);
        b[i] = n;
        if (c >= 0xd800 && c < 0xdc00) { n += 4; b[++i] = n; } else n += c < 128 ? 1 : c < 2048 ? 2 : 3;
        b[i + 1] = n;
      }
    }
  }

  span(a, b = this.last) { return this.bytes ? { start: this.bytes[a] + 1, end: this.bytes[b] + 1 } : { start: a + 1, end: b + 1 }; }
  fail(text, at = this.start) { throw new Fail(text, at); }

  // ---- tokens
  skip() {
    const { src } = this;
    let i = this.pos;
    for (;;) {
      const c = src.charCodeAt(i);
      if (c === 32 || c === 9) i++;
      else if (c === 47 && src.charCodeAt(i + 1) === 47) { while (i < src.length && !isBreak(src.charCodeAt(i))) i++; }
      else if (c === 47 && src.charCodeAt(i + 1) === 42) {
        const e = src.indexOf('*/', i + 2);
        if (e < 0) this.fail('Unterminated block comment', i);
        if (!this.nl && /[\n\r\u2028\u2029]/.test(src.slice(i, e))) this.nl = true;
        i = e + 2;
      } else if (isBreak(c)) { this.nl = true; i++; }
      else if (!this.module && ((c === 60 && src.startsWith('<!--', i)) || (c === 45 && (this.nl || i === 0) && src.startsWith('-->', i)))) { while (i < src.length && !isBreak(src.charCodeAt(i))) i++; }
      else if (isSpace(c)) i++;
      else break;
    }
    this.pos = i;
  }

  next() {
    const { src } = this;
    this.last = this.end;
    this.nl = false;
    this.escaped = false;
    this.skip();
    const i = this.start = this.pos, c = src.charCodeAt(i);
    if (i >= src.length) return this.set(END, '', i);
    if (isStart(c)) {
      let e = i + 1;
      while (isPart(src.charCodeAt(e))) e++;
      const d = src.charCodeAt(e);
      return d === 92 || d > 127 ? this.word(i, NAME) : this.set(NAME, src.slice(i, e), e);
    }
    if ((c >= 48 && c <= 57) || (c === 46 && /\d/.test(src[i + 1]))) return this.number(i);
    if (c === 34 || c === 39) return this.string(i, c);
    if (c === 96) return this.set(TPL, '`', i + 1);
    if (c === 35) return this.word(i + 1, PRIV);
    if (c === 92 || c > 127) return this.word(i, NAME);
    if (c === 63 && src.charCodeAt(i + 1) === 46 && /\d/.test(src[i + 2])) return this.set(OP, '?', i + 1);
    for (const op of OPS[c] || []) if (op.length === 1 || src.startsWith(op, i)) return this.set(OP, op, i + op.length);
    this.fail(`Unexpected character '${String.fromCodePoint(src.codePointAt(i))}'`, i);
  }
  set(tok, val, end) { this.tok = tok; this.val = val; this.end = this.pos = end; }

  word(i, tok) {
    const { src } = this;
    let out = '', e = i;
    for (;;) {
      let ch = e < src.length ? String.fromCodePoint(src.codePointAt(e)) : '', n = ch.length;
      if (ch === '\\') {
        const m = /^\\u(?:\{([\da-fA-F]+)\}|([\da-fA-F]{4}))/.exec(src.slice(e, e + 14));
        if (!m) this.fail('Expected unicode escape', e);
        ch = String.fromCodePoint(parseInt(m[1] || m[2], 16));
        n = m[0].length;
        this.escaped = true;
      }
      if (!ch || !(out ? ID_PART : ID_START).test(ch)) break;
      out += ch;
      e += n;
    }
    if (!out) this.fail(`Unexpected character '${src[i] || ''}'`, i);
    this.set(tok, out, e);
  }

  number(i) {
    const m = /^(?:0[xX][\da-fA-F_]+n?|0[oO][0-7_]+n?|0[bB][01_]+n?|0\d+(?=[^\d.eE]|$)|(?:\d[\d_]*)n|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?[\d_]+)?)/.exec(this.src.slice(i, i + 400));
    let raw = m[0], e = i + raw.length;
    if (e === i + 400) { while (isPart(this.src.charCodeAt(e)) || this.src[e] === '.') e++; raw = this.src.slice(i, e); }
    if (isStart(this.src.charCodeAt(e))) this.fail('Identifier cannot follow number', e);
    this.set(raw.endsWith('n') && !/^0[xX].*[^n]$/.test(raw) ? BIG : NUM, raw, e);
  }

  string(i, q) {
    const { src } = this;
    let e = i + 1, c, esc = false;
    while ((c = src.charCodeAt(e)) !== q) {
      if (e >= src.length || c === 10 || c === 13) this.fail('Unterminated string constant', i);
      if (c === 92) { esc = true; if (src.charCodeAt(e + 1) === 13 && src.charCodeAt(e + 2) === 10) e++; e++; }
      e++;
    }
    this.set(STR, esc ? this.cooked(src.slice(i + 1, e), i + 1) : src.slice(i + 1, e), e + 1);
    this.escaped = esc;
  }

  // The text that a string or a template means; null: a template's with an escape that means nothing.
  cooked(s, at, template) {
    let bad = false;
    const out = s.replace(/\\(?:u\{([\da-fA-F]+)\}|u([\da-fA-F]{4})|x([\da-fA-F]{2})|(\r\n|[\n\r\u2028\u2029])|([0-3][0-7]{0,2}|[4-7][0-7]?)|([^]))/g, (all, u, u4, x, line, oct, ch) => {
      if (u || u4 || x) { const n = parseInt(u || u4 || x, 16); if (n > 0x10ffff) { bad = true; return ''; } return String.fromCodePoint(n); }
      if (line) return '';
      if (oct) { if (template && oct !== '0') bad = true; return String.fromCharCode(parseInt(oct, 8)); }
      if (ch === 'u' || ch === 'x') { bad = true; return ''; }
      return { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v' }[ch] ?? ch;
    });
    if (!bad) return this.alone(out);
    return template ? null : this.fail('Bad character escape sequence', at);
  }
  // (SWC: half of a pair stays the escape it was, and what only looks like an escape gets another \\)
  alone(s) {
    if (s.includes('\\u')) s = s.replace(/\\(?=u[\da-fA-F]{4})/g, '\\\\');
    return /[\ud800-\udfff]/.test(s) ? s.replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (c) => c.length > 1 ? c : '\\u' + c.charCodeAt(0).toString(16).toUpperCase()) : s;
  }

  save() { return [this.pos, this.tok, this.val, this.start, this.end, this.last, this.nl, this.escaped]; }
  back(s) { [this.pos, this.tok, this.val, this.start, this.end, this.last, this.nl, this.escaped] = s; }
  peek(f) { const s = this.save(); this.next(); const r = f(); this.back(s); return r; }
  attempt(f) {                                     // what f gives, or null, and nothing has happened
    const s = this.save(), { async, gen, noIn, noCond, inTest, ambient } = this;
    try { return f(); } catch (e) {
      if (!(e instanceof Fail)) throw e;
      this.back(s);
      Object.assign(this, { async, gen, noIn, noCond, inTest, ambient });
      return null;
    }
  }
  with(o, f) {
    const old = {};
    for (const k in o) { old[k] = this[k]; this[k] = o[k]; }
    const r = f();
    Object.assign(this, old);
    return r;
  }

  is(op) { return this.tok === OP && this.val === op; }
  isWord(w) { return this.tok === NAME && this.val === w && !this.escaped; }
  eat(op) { if (this.tok === OP && this.val === op) { this.next(); return true; } return false; }
  eatWord(w) { if (this.isWord(w)) { this.next(); return true; } return false; }
  expect(op) { if (!this.eat(op)) this.fail(`Expected '${op}', got ${this.what()}`); }
  expectWord(w) { if (!this.eatWord(w)) this.fail(`Expected '${w}', got ${this.what()}`); }
  what() { return this.tok === END ? "'<eof>'" : `'${this.src.slice(this.start, this.end)}'`; }
  semi() {
    if (this.eat(';')) return;
    if (!this.is('}') && this.tok !== END && !this.nl) this.fail(`Expected ';', '}' or <eof>`);
  }
  // > alone to what it begins: >>=
  glue() {
    if (this.tok !== OP || this.val !== '>') return;
    const m = /^>(?:>>=|>>|>=|>|=)?/.exec(this.src.slice(this.start, this.start + 4))[0];
    if (m.length > 1) this.set(OP, m, this.start + m.length);
  }
  // the first character of an operator alone: < of <<
  split(op) {
    if (this.tok === OP && this.val !== op && this.val.startsWith(op) && (op !== '?' || this.val === '??')) this.set(OP, op, this.start + op.length);
    return this.is(op);
  }

  // ---- names and literals
  id(at, value, end = this.last) { return { type: 'Identifier', span: this.span(at, end), ctxt: 0, value, optional: false }; }
  key(at, value, end = this.last) { return { type: 'Identifier', span: this.span(at, end), value }; }
  isId() { return this.tok === NAME && (!RESERVED.has(this.val)) && !(this.async && this.val === 'await' && !this.ambient) && !(this.gen && this.val === 'yield'); }
  ident() {
    if (!this.isId()) this.fail(`Expected ident, got ${this.what()}`);
    const { start, val } = this;
    this.next();
    return this.id(start, val);
  }
  anyName(make) { if (this.tok !== NAME) this.fail(`Expected ident, got ${this.what()}`); const { start, val } = this; this.next(); return this[make](start, val); }
  text() {
    if (this.tok !== STR) this.fail(`Expected string literal, got ${this.what()}`);
    const { start, end, val } = this;
    this.next();
    return { type: 'StringLiteral', span: this.span(start), value: val, raw: this.src.slice(start, end) };
  }
  num(minus = '') {
    const { start, val: raw, tok } = this, big = tok === BIG, t = raw.replace(/_/g, '');
    this.next();
    if (big) {
      let n = BigInt(t.slice(0, -1));
      const parts = [];
      for (; n > 0n; n >>= 32n) parts.push(Number(n & 0xffffffffn));
      return { type: 'BigIntLiteral', span: this.span(start), value: [parts.length ? minus ? -1 : 1 : 0, parts], raw: minus + raw };
    }
    const value = /^0[0-7]+$/.test(t) ? parseInt(t, 8) : /^0\d/.test(t) ? parseFloat(t) : Number(t);
    return { type: 'NumericLiteral', span: this.span(start), value: !Number.isFinite(value) ? null : minus ? -value : value, raw: minus + raw };
  }
  regex() {
    const { src, start } = this;
    let i = start + 1, set = false;
    for (;; i++) {
      const c = src[i];
      if (i >= src.length || isBreak(src.charCodeAt(i))) this.fail('Unterminated regexp literal', start);
      if (c === '\\') i++;
      else if (c === '[') set = true;
      else if (c === ']') set = false;
      else if (c === '/' && !set) break;
    }
    let e = i + 1;
    while (isPart(src.charCodeAt(e))) e++;
    this.set(OP, '/', e);
    this.next();
    return { type: 'RegExpLiteral', span: this.span(start), pattern: src.slice(start + 1, i), flags: src.slice(i + 1, e) };
  }
  // at the first `: [what's in it, the quasis]
  template(part, tagged) {
    const { src, start } = this, inside = [], quasis = [];
    let i = this.end;
    for (;;) {
      const a = i;
      while (i < src.length && src[i] !== '`' && !(src[i] === '$' && src[i + 1] === '{')) i += src[i] === '\\' ? 2 : 1;
      if (i >= src.length) this.fail('Unterminated template', start);
      const raw = src.slice(a, i), tail = src[i] === '`', cooked = this.cooked(raw.includes('\r') ? raw.replace(/\r\n?/g, '\n') : raw, a, true);
      if (cooked === null && !tagged) this.fail('Bad character escape sequence', a);
      quasis.push({ type: 'TemplateElement', span: this.span(a, i), tail, cooked, raw });
      this.set(TPL, '`', i + (tail ? 1 : 2));
      this.next();
      if (tail) return [inside, quasis];
      inside.push(part());
      if (!this.is('}')) this.fail(`Expected '}', got ${this.what()}`);
      i = this.end;
    }
  }
  templateLiteral(tagged) {
    const at = this.start, [expressions, quasis] = this.template(() => this.with({ noIn: false, inTest: false }, () => this.expression()), tagged);
    return { type: 'TemplateLiteral', span: this.span(at), expressions, quasis };
  }

  // ---- expressions
  expression() {
    const at = this.start, first = this.assign();
    if (!this.is(',')) return first;
    const expressions = [first];
    while (this.eat(',')) expressions.push(this.assign());
    return { type: 'SequenceExpression', span: this.span(at), expressions };
  }

  assign() {
    const at = this.start;
    if (this.tok === NAME && !this.escaped) {
      if (this.gen && this.val === 'yield') return this.yields();
      if (this.val === 'async') { const f = this.asyncArrow(); if (f) return f; }
    } else if ((this.is('(') || (this.ts && this.split('<'))) && !this.notArrow.has(at)) {
      if (this.is('(') ? this.peek(() => this.mayBeParams()) : !this.jsx || this.peek(() => this.tok === NAME && (this.val === 'const' || this.peek(() => this.is(',') || this.isWord('extends') || this.is('=') && false)))) {
        const f = this.attempt(() => this.arrow(at, false));
        if (f) return f;
      }
      this.notArrow.add(at);
    }
    this.at = at;                                  // (a name here may be an arrow function's parameter)
    const left = this.conditional(at);
    if (this.tok === OP && left.type !== 'ArrowFunctionExpression') {
      this.glue();
      if (ASSIGN.has(this.val)) {
        const operator = this.val, to = operator === '=' ? this.pattern(left, true) : left.type === 'Identifier' ? { ...left, typeAnnotation: null } : left;
        this.next();
        const right = this.with({ inTest: false }, () => this.assign());
        return { type: 'AssignmentExpression', span: this.span(at), operator, left: to, right };
      }
    }
    return left;
  }
  mayBeParams() {
    if (this.tok === OP) return this.val === ')' || this.val === '{' || this.val === '[' || this.val === '...' || this.val === '@';
    if (this.tok !== NAME) return false;
    return this.peek(() => this.tok === OP && (this.val === ',' || this.val === ')' || this.val === ':' || this.val === '?' || this.val === '='));
  }
  asyncArrow() {
    const at = this.start, s = this.save();
    this.next();
    let f = null;
    if (!this.nl) {
      if (this.tok === NAME && !RESERVED.has(this.val)) f = this.peek(() => this.is('=>') && !this.nl) ? this.arrow(at, true) : null;
      else if (this.is('(') || (this.ts && this.split('<'))) f = this.notArrow.has(at) ? null : this.attempt(() => this.arrow(at, true));
    }
    if (!f) { this.back(s); this.notArrow.add(at); }
    return f;
  }
  arrow(at, async) {
    const typeParameters = this.is('<') ? this.typeParams() : null;
    let params, returnType = null;
    if (this.is('(')) {
      const cover = !(async && typeParameters);
      params = this.with({ async: async || this.async, noIn: false, cover }, () => this.params().map((p) => this.arrowParam(p, cover)));
      if (this.ts && this.is(':')) returnType = this.returnType();
    } else { const n = this.ident(); params = [{ ...n, typeAnnotation: null }]; }
    if (!this.is('=>') || this.nl) this.fail(`Expected '=>', got ${this.what()}`);
    return this.arrowRest(at, async, params, typeParameters, returnType);
  }
  // (what SWC read as an expression first has other spans: with a name's type, without an array's or an argument's dots)
  arrowParam({ pat }, cover) {
    if (!pat) this.fail('A parameter property is only allowed in a constructor implementation');
    const id = pat.type === 'AssignmentPattern' ? pat.left : pat;
    if (cover && id.type === 'Identifier' && id.typeAnnotation) id.span = { start: id.span.start, end: id.typeAnnotation.span.end };
    return pat;
  }
  arrowRest(at, async, params, typeParameters, returnType) {
    const { inTest } = this;
    this.next();
    const body = this.with({ async, gen: false, inTest: false, cover: false, inFunction: true }, () => this.is('{') ? this.with({ noIn: false }, () => this.functionBody()) : this.assign());
    if (inTest && returnType && !this.is(':')) this.fail("Expected ':'");           // a ? (b) : c => d
    return { type: 'ArrowFunctionExpression', span: this.span(at), ctxt: 0, params, body, async, generator: false, typeParameters, returnType };
  }
  yields() {
    const at = this.start;
    this.next();
    let argument = null, delegate = false;
    if (!this.nl) {
      delegate = this.eat('*');
      if (delegate || !(this.tok === END || (this.tok === OP && [')', ']', '}', ',', ';', ':'].includes(this.val)) || this.isWord('in') || this.isWord('of'))) argument = this.assign();
    }
    return { type: 'YieldExpression', span: this.span(at), argument, delegate };
  }
  conditional(at) {
    const test = this.binary(this.unary(), at, 0);
    if (!this.is('?') || test.type === 'ArrowFunctionExpression') return test;
    this.next();
    const consequent = this.with({ noIn: false, inTest: true }, () => this.assign());
    this.expect(':');
    const alternate = this.assign();
    return { type: 'ConditionalExpression', span: this.span(at), test, consequent, alternate };
  }
  binary(left, at, least) {
    if (left.type === 'ArrowFunctionExpression') return left;
    for (;;) {
      if (this.tok === NAME) {
        if (this.escaped) return left;
        if (this.ts && !this.nl && least < 8 && (this.val === 'as' || this.val === 'satisfies')) {
          const as = this.val === 'as';
          this.next();
          if (as && this.isWord('const')) { this.next(); left = { type: 'TsConstAssertion', span: this.span(at), expression: left }; } else {
            const typeAnnotation = this.type();
            left = { type: as ? 'TsAsExpression' : 'TsSatisfiesExpression', span: this.span(at), expression: left, typeAnnotation };
          }
          continue;
        }
        if (this.val !== 'instanceof' && (this.val !== 'in' || this.noIn)) return left;
      } else if (this.tok === OP) this.glue();
      else return left;
      const p = PRECEDENCE[this.val];
      if (!p || p <= least) return left;
      const operator = this.val;
      this.next();
      const from = this.start, right = this.binary(this.unary(), from, operator === '**' ? p - 1 : p);
      left = { type: 'BinaryExpression', span: this.span(at), operator, left, right };
    }
  }
  unary() {
    const at = this.start;
    if (this.tok === OP) {
      if (this.val === '!' || this.val === '~' || this.val === '+' || this.val === '-') return this.unaryOp(at);
      if (this.val === '++' || this.val === '--') {
        const operator = this.val;
        this.next();
        const argument = this.unary();
        return { type: 'UpdateExpression', span: this.span(at), operator, prefix: true, argument };
      }
      if (this.ts && !this.jsx && this.val === '<') {
        this.next();
        const constant = this.isWord('const') && this.peek(() => this.is('>')), type = constant ? this.next() : this.type();
        this.expect('>');
        const expression = this.unary();
        return constant ? { type: 'TsConstAssertion', span: this.span(at), expression } : { type: 'TsTypeAssertion', span: this.span(at), expression, typeAnnotation: type };
      }
    } else if (this.tok === NAME && !this.escaped) {
      if (this.val === 'typeof' || this.val === 'void' || this.val === 'delete') return this.unaryOp(at);
      if (this.val === 'await' && this.async) {
        this.next();
        const argument = this.unary();
        if (!this.inFunction) this.esm = true;
        return { type: 'AwaitExpression', span: this.span(at), argument };
      }
    }
    const e = this.postfix(at);
    if (this.tok === OP && !this.nl && (this.val === '++' || this.val === '--')) {
      const operator = this.val;
      this.next();
      return { type: 'UpdateExpression', span: this.span(at), operator, prefix: false, argument: e };
    }
    return e;
  }
  unaryOp(at) {
    const operator = this.val;
    this.next();
    const argument = this.unary();
    return { type: 'UnaryExpression', span: this.span(at), operator, argument };
  }

  postfix(at) {
    const e = this.primary(at);
    return e.type === 'ArrowFunctionExpression' ? e : this.chain(e, at, true);
  }
  // .a [b] (c) `d` ! <T>, after e
  chain(e, at, calls) {
    let optional = false;                          // is there a ?. in this chain?
    const link = (base, own) => optional ? { type: 'OptionalChainingExpression', span: base.span, optional: own, base } : base;
    for (;;) {
      if (this.tok === TPL) {
        if (optional) this.fail('Tagged template literals cannot be used in optional chain');
        e = this.tagged(e, at, null);
        continue;
      }
      if (this.tok !== OP) return e;
      const own = this.val === '?.';
      if (own) {
        if (!calls) this.fail('Optional chain cannot appear in the callee of new expressions');
        optional = true;
        this.next();
        if (this.tok === NAME || this.tok === PRIV) { e = link(this.member(e, at), true); continue; }
        if (!this.is('[') && !this.is('(') && !this.is('<')) this.fail(`Unexpected token ${this.what()}`);
      }
      if (this.val === '.') { this.next(); e = link(this.member(e, at), own); }
      else if (this.val === '[') {
        const property = this.computed();
        e = link(e.type === 'Super' ? { type: 'SuperPropExpression', span: this.span(at), obj: e, property } : { type: 'MemberExpression', span: this.span(at), object: e, property }, own);
      } else if (this.val === '(' && calls) e = link(this.call(e, at, null), own);
      else if (this.val === '!' && this.ts && !this.nl) { this.next(); e = { type: 'TsNonNullExpression', span: this.span(at), expression: e }; }
      else if (this.ts && (this.val === '<' || this.val === '<<')) {
        const args = this.attempt(() => { const a = this.typeArgs(); if (own ? !this.is('(') : !this.afterTypeArgs()) this.fail('no type arguments'); return a; });
        if (!args) { if (own) this.fail(`Unexpected token ${this.what()}`); return e; }
        if (this.is('(') && calls) e = link(this.call(e, at, args), own);
        else if (this.tok === TPL) e = this.tagged(e, at, args);
        else e = { type: 'TsInstantiation', span: this.span(at), expression: e, typeArguments: args };
      } else return e;
    }
  }
  afterTypeArgs() {
    if (this.heritageOf && (this.is('{') || this.isWord('implements'))) return true;
    if (this.tok === TPL || this.is('(')) return true;
    if (this.tok === OP && ['<', '>', '+', '-'].includes(this.val)) return false;
    if (this.nl || this.tok === END) return true;
    if (this.tok === OP) return !['[', '{', '!', '~', '/', '/=', '++', '--', '@', '<<'].includes(this.val);
    return this.tok === NAME && (this.val === 'in' || this.val === 'instanceof' || this.val === 'as' || this.val === 'satisfies');
  }
  member(object, at) {
    const from = this.start, value = this.val;
    let property;
    if (this.tok === PRIV) { this.next(); property = { type: 'PrivateName', span: this.span(from), value }; } else property = this.anyName('key');
    return object.type === 'Super' ? { type: 'SuperPropExpression', span: this.span(at), obj: object, property } : { type: 'MemberExpression', span: this.span(at), object, property };
  }
  computed() {
    const at = this.start;
    this.next();
    const expression = this.with({ noIn: false, inTest: false }, () => this.expression());
    this.expect(']');
    return { type: 'Computed', span: this.span(at), expression };
  }
  call(callee, at, typeArguments) {
    const args = this.args();
    return { type: 'CallExpression', span: this.span(at), ctxt: 0, callee, arguments: args, typeArguments };
  }
  tagged(tag, at, typeParameters) {
    const template = this.templateLiteral(true);
    return { type: 'TaggedTemplateExpression', span: this.span(at), ctxt: 0, tag, typeParameters, template };
  }
  spread() {                                       // an argument or an element
    const at = this.start;
    if (!this.eat('...')) return { spread: null, expression: this.assign() };
    const spread = this.span(at);
    return { spread, expression: this.assign() };
  }
  args() {
    return this.with({ noIn: false, inTest: false }, () => {
      const out = [];
      this.expect('(');
      while (!this.is(')')) { out.push(this.spread()); if (!this.eat(',')) break; }
      this.expect(')');
      return out;
    });
  }

  primary(at) {
    const { val } = this;
    switch (this.tok) {
      case NAME: if (!this.escaped) { const e = this.keyword(at, val); if (e) return e; } return this.name(at);
      case NUM: case BIG: return this.num();
      case STR: return this.text();
      case TPL: return this.templateLiteral();
      case PRIV: {
        this.next();
        if (!this.isWord('in')) this.fail(`Unexpected token ${this.what()}`);
        return { type: 'PrivateName', span: this.span(at), value: val };
      }
      case OP:
        if (val === '(') return this.parens(at);
        if (val === '[') {
          return this.with({ noIn: false, inTest: false }, () => {
            const elements = [];
            this.next();
            while (!this.is(']')) {
              if (this.eat(',')) { elements.push(null); continue; }
              elements.push(this.spread());
              if (!this.is(']')) this.expect(',');
              else break;
            }
            this.expect(']');
            const e = { type: 'ArrayExpression', span: this.span(at), elements };
            return e;
          });
        }
        if (val === '{') return this.object(at);
        if (val === '/' || val === '/=') return this.regex();
        if (val === '@') { const d = this.decoratorList(); return this.classLike('ClassExpression', this.start, d, false, false, at); }
        if (val === '<' && this.jsx) return this.element();
    }
    this.fail(this.tok === END ? 'Unexpected eof' : 'Expression expected');
  }
  parens(at) {
    this.next();
    const expression = this.with({ noIn: false, inTest: false }, () => this.expression());
    this.expect(')');
    return { type: 'ParenthesisExpression', span: this.span(at), expression };
  }
  name(at) {
    const may = this.at === at, n = this.ident();
    if (may && this.is('=>') && !this.nl) return this.arrowRest(at, false, [{ ...n, typeAnnotation: null }], null, null);
    return n;
  }
  keyword(at, val) {
    switch (val) {
      case 'function': return this.functionLike('FunctionExpression', at, false, false);
      case 'async': if (this.peek(() => this.isWord('function') && !this.nl)) { this.next(); return this.functionLike('FunctionExpression', at, true, false); } return null;
      case 'class': return this.classLike('ClassExpression', at, [], false, false);
      case 'this': this.next(); return { type: 'ThisExpression', span: this.span(at) };
      case 'null': this.next(); return { type: 'NullLiteral', span: this.span(at) };
      case 'true': case 'false': this.next(); return { type: 'BooleanLiteral', span: this.span(at), value: val === 'true' };
      case 'super': this.next(); if (!this.is('(') && !this.is('.') && !this.is('[')) this.fail('Invalid access to super', at); return { type: 'Super', span: this.span(at) };
      case 'new': return this.newLike(at);
      case 'import': {
        this.next();
        if (this.eat('.')) {
          const phase = this.val;
          if (this.tok !== NAME) this.fail('Expected ident');
          this.next();
          if (phase === 'meta') { this.esm = true; return { type: 'MetaProperty', span: this.span(at), kind: 'import.meta' }; }
          if ((phase !== 'defer' && phase !== 'source') || !this.is('(')) this.fail('Expected ident: meta');
          return { type: 'Import', span: this.span(at), phase };
        }
        if (!this.is('(')) this.fail(`Expected '(', got ${this.what()}`);
        return { type: 'Import', span: this.span(at), phase: 'evaluation' };
      }
    }
    return null;
  }
  newLike(at) {
    this.next();
    if (this.eat('.')) { if (!this.isWord('target')) this.fail('Expected target'); this.next(); return { type: 'MetaProperty', span: this.span(at), kind: 'new.target' }; }
    const from = this.start, callee = this.chain(this.isWord('new') ? this.newLike(from) : this.primary(from), from, false), args = this.is('(') ? this.args() : null;
    let e = callee, typeArguments = null;
    if (args && callee.type === 'TsInstantiation') { e = callee.expression; typeArguments = callee.typeArguments; }
    return { type: 'NewExpression', span: this.span(at), ctxt: 0, callee: e, arguments: args, typeArguments };
  }

  propName() {
    if (this.tok === STR) return this.text();
    if (this.tok === NUM || this.tok === BIG) return this.num();
    if (this.is('[')) return this.with({ noIn: false, inTest: false }, () => { const at = this.start; this.next(); const expression = this.assign(); this.expect(']'); return { type: 'Computed', span: this.span(at), expression }; });
    return this.anyName('key');
  }
  // does a word here stand alone, as a key of its own?
  keyEnds() { return this.tok === END || (this.tok === OP && ['(', ',', '}', ':', '=', ';', '?', '!', '<'].includes(this.val)); }
  object(at) {
    const properties = [];
    this.next();
    return this.with({ noIn: false, inTest: false }, () => {
      while (!this.is('}')) { properties.push(this.property()); if (!this.eat(',')) break; }
      this.expect('}');
      return { type: 'ObjectExpression', span: this.span(at), properties };
    });
  }
  property() {
    const at = this.start;
    if (this.eat('...')) { const spread = this.span(at); return { type: 'SpreadElement', spread, arguments: this.assign() }; }
    let async = false, generator = false, kind = '';
    if (this.tok === NAME && !this.escaped && ['async', 'get', 'set'].includes(this.val) && !this.peek(() => this.keyEnds() || (this.nl && this.val0 === 'async'))) {
      if (this.val === 'async') async = true; else kind = this.val;
      this.next();
    }
    if (this.eat('*')) generator = true;
    const plain = this.tok === NAME && this.isId(), key = this.propName();
    if (kind) {
      const f = this.functionRest(at, false, false);
      return { type: kind === 'get' ? 'GetterProperty' : 'SetterProperty', span: this.span(at), key, function: f };
    }
    if (async || generator || this.is('(') || this.is('<')) return { type: 'MethodProperty', key, ...this.functionRest(at, async, generator) };
    if (this.eat(':')) return { type: 'KeyValueProperty', key, value: this.assign() };
    if (!plain) this.fail(`Expected ':', got ${this.what()}`);
    const id = { type: 'Identifier', span: key.span, ctxt: 0, value: key.value, optional: false };
    if (!this.is('=')) return id;
    const eq = this.start;
    this.next();
    const value = this.assign();
    (this.defaults ||= new Map()).set(id, eq);     // { a = 1 }: only right as a pattern
    return { type: 'AssignmentProperty', span: this.span(at), key: id, value };
  }

  // An expression that turns out to be assigned to. SWC keeps what isn't a pattern as it is.
  pattern(e, outer) {
    switch (e.type) {
      case 'Identifier': return { ...e, typeAnnotation: null };
      case 'ArrayExpression': return { type: 'ArrayPattern', span: e.span, elements: e.elements.map((x) => x && (x.spread ? this.rest(x.spread, x.expression) : this.pattern(x.expression))), optional: false, typeAnnotation: null };
      case 'ObjectExpression': return { type: 'ObjectPattern', span: e.span, properties: e.properties.map((p) => {
        switch (p.type) {
          case 'Identifier': return { type: 'AssignmentPatternProperty', span: p.span, key: { ...p, typeAnnotation: null }, value: null };
          case 'AssignmentProperty': return { type: 'AssignmentPatternProperty', span: p.span, key: { ...p.key, typeAnnotation: null }, value: p.value };
          case 'KeyValueProperty': return { type: 'KeyValuePatternProperty', key: p.key, value: this.pattern(p.value) };
          case 'SpreadElement': return this.rest(p.spread, p.arguments, p.spread);
          default: return this.fail('Not a pattern', this.last);
        }
      }), optional: false, typeAnnotation: null };
      case 'AssignmentExpression': if (!outer && e.operator === '=') return { type: 'AssignmentPattern', span: e.span, left: e.left, right: e.right }; break;
      case 'MemberExpression': case 'SuperPropExpression': case 'ParenthesisExpression': case 'TsNonNullExpression': case 'TsAsExpression': case 'TsSatisfiesExpression': case 'TsTypeAssertion': case 'TsInstantiation': case 'CallExpression': return e;
    }
    this.fail('Not a pattern', this.last);
  }
  rest(dots, e, from = e.span) { return { type: 'RestElement', span: { start: from.start, end: e.span.end }, rest: dots, argument: this.pattern(e), typeAnnotation: null }; }

  // ---- what declares names
  binding() {
    const at = this.start;
    if (this.eat('[')) {
      const elements = [];
      while (!this.is(']')) {
        if (this.eat(',')) { elements.push(null); continue; }
        elements.push(this.is('...') ? this.bindingRest() : this.bindingDefault());
        if (!this.is(']')) this.expect(',');
      }
      this.expect(']');
      return { type: 'ArrayPattern', span: this.span(at), elements, optional: false, typeAnnotation: null };
    }
    if (this.eat('{')) {
      const properties = [];
      while (!this.is('}')) {
        if (this.is('...')) properties.push(this.bindingRest(true));
        else {
          const from = this.start, plain = this.isId(), key = this.propName();
          if (this.eat(':')) properties.push({ type: 'KeyValuePatternProperty', key, value: this.bindingDefault() });
          else {
            if (!plain) this.fail(`Expected ':', got ${this.what()}`);
            const value = this.eat('=') ? this.with({ noIn: false, inTest: false }, () => this.assign()) : null;
            properties.push({ type: 'AssignmentPatternProperty', span: this.span(from), key: { type: 'Identifier', span: key.span, ctxt: 0, value: key.value, optional: false, typeAnnotation: null }, value });
          }
        }
        if (!this.eat(',')) break;
      }
      this.expect('}');
      return { type: 'ObjectPattern', span: this.span(at), properties, optional: false, typeAnnotation: null };
    }
    return { ...this.ident(), typeAnnotation: null };
  }
  bindingRest(inObject) {
    const at = this.start;
    this.next();
    const rest = this.span(at), from = this.start, argument = this.binding(), typeAnnotation = this.ts && this.is(':') ? this.annotation() : null;
    return { type: 'RestElement', span: this.span(this.cover && !inObject && !typeAnnotation ? from : at), rest, argument, typeAnnotation };
  }
  bindingDefault(typed) {
    const at = this.start, left = this.binding();
    if (typed && this.ts) this.typed(left, at);
    if (!this.eat('=')) return left;
    const right = this.with({ noIn: false, inTest: false }, () => this.assign());
    return { type: 'AssignmentPattern', span: this.span(at), left, right };
  }
  typed(p, at) {                                   // a?: T
    if (this.is('?')) { this.next(); p.optional = true; }
    if (this.is(':')) { p.typeAnnotation = this.annotation(); if (p.type !== 'Identifier') p.span = this.span(at); }
    else if (p.optional && p.type !== 'Identifier') p.span = this.span(at);
  }

  // ( ... ): Parameters, without `this`, which goes to this.thisParam
  params() {
    const out = [];
    this.expect('(');
    this.thisParam = undefined;
    let thisParam;
    while (!this.is(')')) {
      const at = this.start, decorators = this.is('@') ? this.decoratorList() : [];
      if (this.ts && this.isWord('this') && !out.length) {
        this.next();
        const thisSpan = this.span(at), typeAnnotation = this.is(':') ? this.annotation() : null;
        thisParam = { type: 'TsThisParameter', span: this.span(at), thisSpan, typeAnnotation };
      } else {
        let accessibility = null, override = false, readonly = false, own = false;
        while (this.ts && this.tok === NAME && ['public', 'private', 'protected', 'readonly', 'override'].includes(this.val) && this.peek(() => this.tok === NAME || this.is('{') || this.is('['))) {
          if (this.val === 'readonly') readonly = true; else if (this.val === 'override') override = true; else accessibility = this.val;
          own = true;
          this.next();
        }
        const from = this.start, pat = this.is('...') ? this.bindingRest() : this.bindingDefault(true);
        if (own) out.push({ type: 'TsParameterProperty', span: this.span(at), decorators, accessibility, override, readonly, param: pat });
        else out.push({ type: 'Parameter', span: this.span(at), decorators, pat });
      }
      if (!this.eat(',')) break;
    }
    this.expect(')');
    this.thisParam = thisParam;
    return out;
  }

  // From ( or <: SWC's Function. at: where its span begins.
  functionRest(at, async, generator, decorators = [], ctor) {
    return this.with({ async, gen: generator, noIn: false, inTest: false, cover: false }, () => {
      const typeParameters = this.ts && this.is('<') ? this.typeParams() : null, params = this.params(), { thisParam } = this;
      const returnType = this.ts && this.is(':') ? this.returnType() : null;
      let body = null;
      if (this.is('{')) body = this.functionBody();
      else if (!this.ts) this.fail(`Expected '{', got ${this.what()}`);
      else this.semi();
      const f = thisParam ? { thisParam } : {};
      return Object.assign(f, { params, decorators, span: this.span(at), ctxt: 0, body, generator, async, typeParameters, returnType });
    });
  }
  functionBody() {
    const at = this.start, old = this.inFunction;
    this.inFunction = true;
    this.expect('{');
    const stmts = this.statements();
    this.expect('}');
    this.inFunction = old;
    return { type: 'FunctionBody', span: this.span(at), stmts };
  }
  functionLike(type, at, async, declare) {
    this.next();
    const generator = this.eat('*');
    let identifier = null;
    if (!this.is('(') && !this.is('<')) identifier = type === 'FunctionExpression' ? this.with({ async, gen: generator }, () => this.ident()) : this.ident();
    const f = this.functionRest(at, async, generator);
    return type === 'FunctionExpression' ? { type, identifier, ...f } : { type, identifier, declare, ...f };
  }

  decoratorList() {
    const out = [];
    while (this.is('@')) {
      const at = this.start;
      if (!this.decorators) this.fail('Unexpected token `@`. Expected decorators to be enabled');
      this.next();
      const from = this.start;
      let expression;
      if (this.is('(')) { expression = this.with({ noIn: false, inTest: false }, () => { this.next(); const e = this.expression(); this.expect(')'); return e; }); expression = { type: 'ParenthesisExpression', span: this.span(from), expression }; if (this.plainParens !== true) expression = expression.expression; }
      else {
        expression = this.ident();
        while (this.eat('.')) expression = this.member(expression, from);
        const args = this.ts && this.is('<') ? this.typeArgs() : null;
        if (this.is('(')) expression = this.call(expression, from, args);
      }
      out.push({ type: 'Decorator', span: this.span(at), expression });
    }
    return out;
  }

  // at `class`; from: where the span begins
  classLike(type, at, decorators, declare, isAbstract, from = at) {
    if (!this.isWord('class')) this.fail(`Expected 'class', got ${this.what()}`);
    this.next();
    let identifier = null, superClass = null, superTypeParams = null;
    if (this.isId() && !(this.val === 'implements' && this.ts && this.peek(() => this.tok === NAME))) identifier = this.ident();
    const typeParams = this.ts && this.is('<') ? this.typeParams() : null;
    if (this.eatWord('extends')) {
      const e = this.start, s = this.with({ at: -1, heritageOf: true }, () => this.chain(this.isWord('new') ? this.newLike(e) : this.primary(e), e, true));
      if (s.type === 'TsInstantiation') { superClass = s.expression; superTypeParams = s.typeArguments; } else superClass = s;
    }
    const list = this.ts && this.eatWord('implements') ? this.heritage() : [];
    this.expect('{');
    const body = this.with({ noIn: false, inTest: false, ambient: this.ambient || declare }, () => {
      const out = [];
      while (!this.is('}')) out.push(this.classMember());
      return out;
    });
    this.expect('}');
    const rest = { span: this.span(from), ctxt: 0, decorators, body, superClass, isAbstract, typeParams, superTypeParams, implements: list };
    return type === 'ClassExpression' ? { type, identifier, ...rest } : { type, identifier, declare, ...rest };
  }
  heritage() {
    const out = [];
    do {
      const at = this.start;
      let expression = this.anyName('id');
      while (this.eat('.')) expression = this.member(expression, at);
      const typeArguments = this.split('<') ? this.typeArgs() : null;
      out.push({ type: 'TsExpressionWithTypeArguments', span: this.span(at), expression, typeArguments });
    } while (this.eat(','));
    return out;
  }
  classMember() {
    const at = this.start;
    if (this.eat(';')) return { type: 'EmptyStatement', span: this.span(at) };
    const decorators = this.is('@') ? this.decoratorList() : [];
    let accessibility = null, isStatic = false, isAbstract = false, isOverride = false, readonly = false, declare = false, accessor = false, async = false, kind = 'method', generator = false;
    const from = this.start;
    while (this.tok === NAME && !this.escaped) {
      const w = this.val, own = this.peek(() => this.keyEnds() || (this.nl && w !== 'static' && w !== 'get' && w !== 'set' && w !== 'public' && w !== 'private' && w !== 'protected'));
      if (own) break;
      if (w === 'static') {
        if (isStatic) break;
        if (this.peek(() => this.is('{'))) {
          this.next();
          const body = this.with({ async: false, gen: false }, () => this.block());
          return { type: 'StaticBlock', span: this.span(at), body };
        }
        isStatic = true;
      } else if (w === 'async') async = true;
      else if (w === 'get' || w === 'set') { if (this.peek(() => this.is('*'))) break; kind = w + 'ter'; this.next(); break; }
      else if (w === 'accessor') accessor = true;
      else if (!this.ts) break;
      else if (w === 'public' || w === 'private' || w === 'protected') accessibility = w;
      else if (w === 'abstract') isAbstract = true;
      else if (w === 'override') isOverride = true;
      else if (w === 'readonly') readonly = true;
      else if (w === 'declare') declare = true;
      else break;
      this.next();
      if (async) break;
    }
    if (this.eat('*')) generator = true;
    if (this.ts && this.is('[')) {
      const sign = this.attempt(() => this.indexSignature(at, readonly, isStatic));
      if (sign) return sign;
    }
    const keyAt = this.start, priv = this.tok === PRIV;
    let key;
    if (priv) { const value = this.val; this.next(); key = { type: 'PrivateName', span: this.span(keyAt), value }; } else key = this.propName();
    const isOptional = this.ts && this.eat('?');
    if (this.is('(') || this.is('<')) {
      if (!isStatic && kind === 'method' && !generator && !async && !priv && (key.type === 'Identifier' || key.type === 'StringLiteral') && key.value === 'constructor') {
        const f = this.functionRest(at, false, false);
        return { type: 'Constructor', span: f.span, ctxt: 0, key, params: f.params, body: f.body, accessibility, isOptional };
      }
      const f = this.functionRest(at, async, generator, decorators);
      f.params = f.params.map((p) => p.type === 'Parameter' ? p : this.fail('A parameter property is only allowed in a constructor implementation', at));
      return { type: priv ? 'PrivateMethod' : 'ClassMethod', span: f.span, key, function: f, kind, isStatic, accessibility, isAbstract, isOptional, isOverride };
    }
    const definite = this.ts && !isOptional && this.eat('!'), typeAnnotation = this.ts && this.is(':') ? this.annotation() : null;
    const value = this.eat('=') ? this.with({ async: false, gen: false }, () => this.assign()) : null;
    this.semi();
    const span = this.span(at);
    if (accessor) return { type: 'AutoAccessor', span, key, value, typeAnnotation, isStatic, decorators, accessibility, isAbstract, isOverride, definite };
    if (priv) return { type: 'PrivateProperty', span, ctxt: 0, key, value, typeAnnotation, isStatic, decorators, accessibility, isOptional, isOverride, readonly, definite };
    return { type: 'ClassProperty', span, key, value, typeAnnotation, isStatic, decorators, accessibility, isAbstract, isOptional, isOverride, readonly, declare, definite };
  }

  // ---- statements
  statements(top) {
    const out = [];
    while (this.tok !== END && !this.is('}')) out.push(this.statement(top));
    return out;
  }
  block() {
    const at = this.start;
    this.expect('{');
    const stmts = this.statements();
    this.expect('}');
    return { type: 'BlockStatement', span: this.span(at), ctxt: 0, stmts };
  }
  group() { this.expect('('); const e = this.expression(); this.expect(')'); return e; }

  // sub: it's the body of an if or a loop, where `let` alone on a line is a name
  statement(top, sub) {
    const at = this.start;
    if (this.tok === OP) {
      if (this.val === '{') return this.block();
      if (this.val === ';') { this.next(); return { type: 'EmptyStatement', span: this.span(at) }; }
      if (this.val === '@') {
        const d = this.decoratorList();
        if (this.isWord('export')) return this.exported(this.start, d);
        const from = this.start, isAbstract = this.eatWord('abstract');
        return this.classLike('ClassDeclaration', this.start, d, false, isAbstract, isAbstract ? from : at);
      }
    } else if (this.tok === NAME && !this.escaped) {
      const s = this.wordStatement(at, this.val, top) || (sub && this.val === 'let' && this.peek(() => this.nl && !this.is('[')) ? null : this.declaration(at, false));
      if (s) return s;
    }
    const expression = this.expression();
    if (expression.type === 'Identifier' && this.is(':')) {
      this.next();
      const body = this.statement(false, true);
      return { type: 'LabeledStatement', span: this.span(at), label: expression, body };
    }
    this.semi();
    return { type: 'ExpressionStatement', span: this.span(at), expression };
  }
  wordStatement(at, w, top) {
    switch (w) {
      case 'if': {
        this.next();
        const test = this.group(), consequent = this.statement(false, true), alternate = this.eatWord('else') ? this.statement(false, true) : null;
        return { type: 'IfStatement', span: this.span(at), test, consequent, alternate };
      }
      case 'return': case 'throw': {
        this.next();
        const argument = this.is(';') || this.is('}') || this.tok === END || this.nl ? null : this.expression();
        if (w === 'throw' && !argument) this.fail('Expression expected');
        this.semi();
        return { type: w === 'return' ? 'ReturnStatement' : 'ThrowStatement', span: this.span(at), argument };
      }
      case 'break': case 'continue': {
        this.next();
        const label = this.tok === NAME && !this.nl && this.isId() ? this.ident() : null;
        this.semi();
        return { type: w === 'break' ? 'BreakStatement' : 'ContinueStatement', span: this.span(at), label };
      }
      case 'for': return this.forLike(at);
      case 'while': { this.next(); const test = this.group(), body = this.statement(false, true); return { type: 'WhileStatement', span: this.span(at), test, body }; }
      case 'do': { this.next(); const body = this.statement(false, true); this.expectWord('while'); const test = this.group(); this.eat(';'); return { type: 'DoWhileStatement', span: this.span(at), test, body }; }
      case 'with': { this.next(); const object = this.group(), body = this.statement(false, true); return { type: 'WithStatement', span: this.span(at), object, body }; }
      case 'debugger': this.next(); this.semi(); return { type: 'DebuggerStatement', span: this.span(at) };
      case 'switch': {
        this.next();
        const discriminant = this.group(), cases = [];
        this.expect('{');
        while (!this.is('}')) {
          const from = this.start;
          let test = null;
          if (this.eatWord('case')) test = this.expression(); else this.expectWord('default');
          this.expect(':');
          const consequent = [];
          while (!this.is('}') && !this.isWord('case') && !this.isWord('default') && this.tok !== END) consequent.push(this.statement());
          cases.push({ type: 'SwitchCase', span: this.span(from), test, consequent });
        }
        this.expect('}');
        return { type: 'SwitchStatement', span: this.span(at), bodyCtxt: 0, discriminant, cases };
      }
      case 'try': {
        this.next();
        const block = this.block();
        let handler = null, finalizer = null;
        const from = this.start;
        if (this.eatWord('catch')) {
          let param = null;
          if (this.eat('(')) { param = this.binding(); if (this.ts && this.is(':')) param.typeAnnotation = this.annotation(); this.expect(')'); }
          const body = this.block();
          handler = { type: 'CatchClause', span: this.span(from), param, body };
        }
        if (this.eatWord('finally')) finalizer = this.block();
        if (!handler && !finalizer) this.fail(`Expected 'catch' or 'finally', got ${this.what()}`);
        return { type: 'TryStatement', span: this.span(at), block, handler, finalizer };
      }
      case 'import':
        if (this.peek(() => this.is('(') || this.is('.'))) return null;
        if (!top) this.fail("'import', and 'export' are not permitted here");
        return this.imported(at);
      case 'export': if (!top) this.fail("'import', and 'export' are not permitted here"); return this.exported(at, []);
    }
    return null;
  }

  variables(at, kind, declare, inFor) {
    const declarations = [];
    do {
      const from = inFor && kind.endsWith('using') ? at : this.start, id = this.binding();
      const definite = this.ts && id.type === 'Identifier' && !this.nl && this.eat('!');
      if (this.ts && this.is(':')) id.typeAnnotation = this.annotation();
      const init = this.eat('=') ? this.assign() : null;
      declarations.push({ type: 'VariableDeclarator', span: this.span(from), id, init, definite });
    } while (this.eat(','));
    if (!inFor) this.semi();
    if (kind === 'using' || kind === 'await using') return { type: 'UsingDeclaration', span: this.span(at), isAwait: kind !== 'using', decls: declarations };
    return { type: 'VariableDeclaration', span: this.span(at), ctxt: 0, kind, declare, declarations };
  }
  // var, let, const, using, await using: its kind, and it's gone past; or ''
  variableWord(inFor) {
    const w = this.val;
    if (this.tok !== NAME || this.escaped) return '';
    if (w === 'var' || (w === 'const' && !(this.ts && this.peek(() => this.isWord('enum'))))) { this.next(); return w; }
    if (w === 'let' && this.peek(() => this.is('[') || this.is('{') || (this.tok === NAME && !(inFor && this.val === 'of' && !this.peek(() => this.isWord('of') || this.is('=') || this.is(';') || this.is(',') || this.isWord('in'))) && this.val !== 'in' && this.val !== 'instanceof'))) { this.next(); return w; }
    const names = () => this.tok === NAME && !this.nl && !RESERVED.has(this.val) && !(inFor && this.val === 'of' && !this.peek(() => this.is('=') || this.is(';')));
    if (w === 'using' && this.peek(names)) { this.next(); return w; }
    if (w === 'await' && this.async && this.peek(() => this.isWord('using') && !this.nl && this.peek(names))) { this.next(); this.next(); if (!this.inFunction) this.esm = true; return 'await using'; }
    return '';
  }
  forLike(at) {
    this.next();
    const wait = this.eatWord('await');
    if (wait && !this.inFunction) this.esm = true;
    this.expect('(');
    const from = this.start;
    let init = null;
    if (!this.is(';')) {
      const kind = this.variableWord(true);
      if (kind) init = this.with({ noIn: true }, () => this.variables(from, kind, false, true));
      else {
        const e = this.with({ noIn: true }, () => this.expression());
        init = this.isWord('of') || this.isWord('in') ? this.pattern(e, true) : e;
      }
      const of = this.isWord('of');
      if (of || this.isWord('in')) {
        this.next();
        const right = of ? this.assign() : this.expression();
        this.expect(')');
        const body = this.statement(false, true);
        return of ? { type: 'ForOfStatement', span: this.span(at), await: wait, left: init, right, body } : { type: 'ForInStatement', span: this.span(at), left: init, right, body };
      }
    }
    this.expect(';');
    const test = this.is(';') ? null : this.expression();
    this.expect(';');
    const update = this.is(')') ? null : this.expression();
    this.expect(')');
    const body = this.statement(false, true);
    return { type: 'ForStatement', span: this.span(at), init, test, update, body };
  }

  // A declaration, or null: it isn't one. at: where it begins (`declare`).
  declaration(at, declare) {
    const w = this.val, kind = this.variableWord();
    if (kind) return this.variables(at, kind, declare);
    if (w === 'function') return this.functionLike('FunctionDeclaration', at, false, declare);
    if (w === 'class') return this.classLike('ClassDeclaration', at, [], declare, false, at);
    if (w === 'async' && this.peek(() => this.isWord('function') && !this.nl)) { this.next(); return this.functionLike('FunctionDeclaration', at, true, declare); }
    if (!this.ts || this.tok !== NAME) return null;
    const named = () => this.peek(() => this.tok === NAME && !this.nl && !RESERVED.has(this.val));
    switch (w) {
      case 'const': case 'enum': {
        const isConst = this.eatWord('const');
        this.next();
        const id = this.ident(), members = [];
        this.expect('{');
        while (!this.is('}')) {
          const from = this.start;
          let key;
          if (this.is('[')) { this.next(); key = this.tok === TPL ? this.templateLiteral() : this.text(); if (key.type === 'TemplateLiteral') key = { type: 'StringLiteral', span: key.span, value: key.quasis[0].cooked, raw: null }; this.expect(']'); } else key = this.tok === STR ? this.text() : this.anyName('id');
          const init = this.eat('=') ? this.assign() : null;
          members.push({ type: 'TsEnumMember', span: this.span(from), id: key, init });
          if (!this.eat(',')) break;
        }
        this.expect('}');
        return { type: 'TsEnumDeclaration', span: this.span(at), declare, isConst, id, members };
      }
      case 'interface': {
        if (!named()) return null;
        this.next();
        const id = this.ident(), typeParams = this.is('<') ? this.typeParams() : null, list = this.eatWord('extends') ? this.heritage() : [], from = this.start, body = this.members();
        return { type: 'TsInterfaceDeclaration', span: this.span(at), id, declare, typeParams, extends: list, body: { type: 'TsInterfaceBody', span: this.span(from), body } };
      }
      case 'type': {
        if (!named()) return null;
        this.next();
        const id = this.ident(), typeParams = this.is('<') ? this.typeParams() : null;
        this.expect('=');
        const typeAnnotation = this.type();
        this.semi();
        return { type: 'TsTypeAliasDeclaration', span: this.span(at), declare, id, typeParams, typeAnnotation };
      }
      case 'abstract': if (!this.peek(() => this.isWord('class') && !this.nl)) return null; this.next(); return this.classLike('ClassDeclaration', at, [], declare, true, at);
      case 'global': if (!this.peek(() => this.is('{'))) return null; { const id = this.ident(); return this.moduleRest(at, declare, true, false, id); }
      case 'module': case 'namespace': {
        if (!this.peek(() => !this.nl && ((this.tok === STR && w === 'module') || (this.tok === NAME && !RESERVED.has(this.val))))) return null;
        this.next();
        return this.moduleRest(at, declare, false, w === 'namespace', this.tok === STR ? this.text() : this.ident());
      }
      case 'declare': {
        if (declare || !this.peek(() => this.tok === NAME && !this.nl)) return null;
        const s = this.save();
        this.next();
        const d = this.with({ ambient: true }, () => this.declaration(at, true));
        if (!d) this.back(s);
        return d;
      }
    }
    return null;
  }
  moduleRest(at, declare, global, namespace, id) {
    const inner = () => {
      if (this.is('.')) {
        this.next();
        const from = this.start, name = this.ident(), body = inner();
        return { type: 'TsNamespaceDeclaration', span: this.span(from), declare: false, global: false, id: name, body };
      }
      const from = this.start;
      this.expect('{');
      const { esm } = this, body = this.with({ ambient: this.ambient || declare }, () => this.statements(true));
      this.esm = esm;
      this.expect('}');
      return { type: 'TsModuleBlock', span: this.span(from), body };
    };
    let body = null;
    if (this.is('{') || this.is('.')) body = inner(); else this.semi();
    return { type: 'TsModuleDeclaration', span: this.span(at), declare, global, namespace, id, body };
  }

  // ---- modules
  attributes() {                                   // with { type: "json" }
    if (!(this.isWord('with') || (this.isWord('assert') && !this.nl))) return null;
    this.next();
    return this.object(this.start);
  }
  moduleName() { return this.tok === STR ? this.text() : this.anyName('id'); }
  imported(at) {
    this.esm = true;
    this.next();
    const make = (specifiers, typeOnly, phase = 'evaluation') => {
      const source = this.text(), w = this.attributes();
      this.semi();
      return { type: 'ImportDeclaration', span: this.span(at), specifiers, source, typeOnly, with: w, phase };
    };
    if (this.tok === STR) return make([], false);
    let typeOnly = false, phase;
    if (this.ts && this.isWord('type') && this.peek(() => this.is('{') || this.is('*') || (this.tok === NAME && (this.val !== 'from' || this.peek(() => this.isWord('from') || this.is('=')))))) { typeOnly = true; this.next(); }
    else if (this.isWord('defer') && this.peek(() => this.is('*'))) { phase = 'defer'; this.next(); }
    else if (this.isWord('source') && this.peek(() => this.tok === NAME && (this.val !== 'from' || this.peek(() => this.isWord('from'))))) { phase = 'source'; this.next(); }
    const specifiers = [];
    if (this.tok === NAME) {
      const from = this.start, local = this.ident();
      if (this.ts && this.is('=')) return this.importEquals(at, local, typeOnly, false);
      specifiers.push({ type: 'ImportDefaultSpecifier', span: this.span(from), local });
      if (!this.eat(',')) { this.expectWord('from'); return make(specifiers, typeOnly, phase); }
    }
    const from = this.start;
    if (this.eat('*')) { this.expectWord('as'); const local = this.ident(); specifiers.push({ type: 'ImportNamespaceSpecifier', span: this.span(from), local }); }
    else {
      this.expect('{');
      while (!this.is('}')) {
        const [span, first, second, isTypeOnly] = this.specifier();
        if (!second && first.type !== 'Identifier') this.fail(`Expected 'as', got ${this.what()}`);
        specifiers.push({ type: 'ImportSpecifier', span, local: second || first, imported: second ? first : null, isTypeOnly });
        if (!this.eat(',')) break;
      }
      this.expect('}');
    }
    this.expectWord('from');
    return make(specifiers, typeOnly, phase);
  }
  // [type] a [as b]
  specifier() {
    const at = this.start;
    let type = false;
    if (this.ts && this.isWord('type')) {          // type; type a; type as; type as as; type as as b
      type = this.peek(() => {
        if (this.is(',') || this.is('}')) return false;
        if (!this.isWord('as')) return true;
        return this.peek(() => this.is(',') || this.is('}') ? true : this.isWord('as') ? this.peek(() => !(this.is(',') || this.is('}'))) : false);
      });
      if (type) this.next();
    }
    const first = this.moduleName(), second = this.eatWord('as') ? this.moduleName() : null;
    return [this.span(at), first, second, type];
  }
  importEquals(at, id, isTypeOnly, isExport) {
    this.next();
    const from = this.start;
    let moduleRef;
    if (this.isWord('require') && this.peek(() => this.is('('))) {
      this.next(); this.next();
      const expression = this.text();
      this.expect(')');
      moduleRef = { type: 'TsExternalModuleReference', span: this.span(from), expression };
    } else moduleRef = this.entity();
    this.semi();
    return { type: 'TsImportEqualsDeclaration', span: this.span(at), isExport, isTypeOnly, id, moduleRef };
  }
  exported(at, before) {
    this.esm = true;
    this.next();
    if (this.eatWord('default')) return this.exportDefault(at, before);
    if (this.ts) {
      if (this.eat('=')) { const expression = this.expression(); this.semi(); return { type: 'TsExportAssignment', span: this.span(at), expression }; }
      if (this.isWord('as') && this.peek(() => this.isWord('namespace'))) { this.next(); this.next(); const id = this.ident(); this.semi(); return { type: 'TsNamespaceExportDeclaration', span: this.span(at), id }; }
      if (this.isWord('import')) {
        this.next();
        const typeOnly = this.isWord('type') && this.peek(() => this.tok === NAME) && this.eatWord('type');
        return this.importEquals(at, this.ident(), typeOnly, true);
      }
    }
    const from = this.start;
    let typeOnly = false;
    if (this.ts && this.isWord('type') && this.peek(() => this.is('{') || this.is('*'))) { typeOnly = true; this.next(); }
    if (this.eat('*')) {
      let name = null;
      if (this.eatWord('as')) { name = this.moduleName(); name = { type: 'ExportNamespaceSpecifier', span: this.span(from), name }; }
      this.expectWord('from');
      const source = this.text(), w = this.attributes();
      this.semi();
      return name ? { type: 'ExportNamedDeclaration', span: this.span(at), specifiers: [name], source, typeOnly, with: w } : { type: 'ExportAllDeclaration', span: this.span(at), source, typeOnly, with: w };
    }
    if (this.is('{')) {
      const specifiers = [];
      this.next();
      while (!this.is('}')) {
        const [span, orig, exported, isTypeOnly] = this.specifier();
        specifiers.push({ type: 'ExportSpecifier', span, orig, exported, isTypeOnly });
        if (!this.eat(',')) break;
      }
      this.expect('}');
      const source = this.eatWord('from') ? this.text() : null, w = source ? this.attributes() : null;
      this.semi();
      return { type: 'ExportNamedDeclaration', span: this.span(at), specifiers, source, typeOnly, with: w };
    }
    let declaration;
    if (this.is('@') || before.length) {
      const d = before.concat(this.is('@') ? this.decoratorList() : []), start = this.start, isAbstract = this.eatWord('abstract');
      declaration = this.classLike('ClassDeclaration', this.start, d, false, isAbstract, start);
    } else declaration = this.tok === NAME && this.declaration(this.start, false);
    if (!declaration) this.fail(`Unexpected token ${this.what()}. Expected export declaration`);
    return { type: 'ExportDeclaration', span: this.span(at), declaration };
  }
  exportDefault(at, before) {
    const from = this.start, make = (decl) => ({ type: 'ExportDefaultDeclaration', span: this.span(at), decl });
    if (this.isWord('function')) return make(this.functionLike('FunctionExpression', from, false));
    if (this.isWord('async') && this.peek(() => this.isWord('function') && !this.nl)) { this.next(); return make(this.functionLike('FunctionExpression', from, true)); }
    const d = before.concat(this.is('@') ? this.decoratorList() : []), start = this.start;
    if (this.isWord('class')) return make(this.classLike('ClassExpression', start, d, false, false));
    if (this.ts && this.isWord('abstract') && this.peek(() => this.isWord('class') && !this.nl)) { this.next(); return make(this.classLike('ClassExpression', this.start, d, false, true, start)); }
    if (this.ts && this.isWord('interface') && this.peek(() => this.tok === NAME && !this.nl)) return make(this.declaration(from, false));
    const expression = this.assign();
    this.semi();
    return { type: 'ExportDefaultExpression', span: this.span(at), expression };
  }

  // ---- types
  annotation() { const at = this.start; this.expect(':'); const typeAnnotation = this.type(); return { type: 'TsTypeAnnotation', span: this.span(at), typeAnnotation }; }
  // : T, or : a is T, : asserts a [is T]
  returnType(arrow) {
    const at = this.start;
    if (arrow) this.expect('=>'); else this.expect(':');
    const typeAnnotation = this.predicate() || this.with({ noCond: false }, () => this.type());
    return { type: 'TsTypeAnnotation', span: this.span(at), typeAnnotation };
  }
  predicate() {
    const at = this.start;
    if (this.tok !== NAME) return null;
    const asserts = this.val === 'asserts' && this.peek(() => this.tok === NAME && !this.nl && this.val !== 'is' || this.isWord('is') && this.peek(() => this.isWord('is')));
    if (!asserts && !(this.peek(() => this.isWord('is') && !this.nl) && (this.val === 'this' || !RESERVED.has(this.val)))) return null;
    if (asserts) this.next();
    const from = this.start, name = this.val;
    this.next();
    const paramName = name === 'this' ? { type: 'TsThisType', span: this.span(from) } : this.id(from, name);
    let typeAnnotation = null;
    if (this.eatWord('is')) { const t = this.start, type = this.type(); typeAnnotation = { type: 'TsTypeAnnotation', span: this.span(t), typeAnnotation: type }; }
    return { type: 'TsTypePredicate', span: this.span(at), asserts, paramName, typeAnnotation };
  }
  typeParams() {
    const at = this.start, parameters = [];
    this.next();
    while (!this.is('>')) { parameters.push(this.typeParam()); if (!this.eat(',')) break; }
    this.expect('>');
    return { type: 'TsTypeParameterDeclaration', span: this.span(at), parameters };
  }
  typeParam() {
    const at = this.start, has = { in: false, out: false, const: false };
    while (this.tok === NAME && (this.val === 'in' || this.val === 'out' || this.val === 'const') && this.peek(() => this.tok === NAME && this.val !== 'extends')) { has[this.val] = true; this.next(); }
    const name = this.ident(), constraint = this.eatWord('extends') ? this.type() : null, value = this.eat('=') ? this.type() : null;
    return { type: 'TsTypeParameter', span: this.span(at), name, ...has, constraint, default: value };
  }
  typeArgs() {
    const at = this.start, params = [];
    if (!this.split('<')) this.fail(`Expected '<', got ${this.what()}`);
    this.next();
    while (!this.is('>')) { params.push(this.with({ noCond: false }, () => this.type())); if (!this.eat(',')) break; }
    this.expect('>');
    return { type: 'TsTypeParameterInstantiation', span: this.span(at), params };
  }
  entity() {
    const at = this.start;
    let left = this.anyName('id');
    while (this.is('.')) { this.next(); const right = this.anyName('key'); left = { type: 'TsQualifiedName', span: this.span(at), left, right }; }
    return left;
  }
  // The parameters of a type: patterns
  typeFnParams() {
    const at = this.start;
    const list = this.with({ ambient: true }, () => this.params()).map((p) => p.pat || p);
    if (this.thisParam) { const t = this.thisParam; list.unshift({ type: 'Identifier', span: t.thisSpan, ctxt: 0, value: 'this', optional: false, typeAnnotation: t.typeAnnotation }); }
    return list;
  }

  type() {
    const at = this.start;
    if (this.split('<') || (this.is('(') && this.peek(() => this.mayBeTypeParams()))) { const f = this.attempt(() => this.functionType(at)); if (f) return f; }
    if (this.isWord('new') || (this.isWord('abstract') && this.peek(() => this.isWord('new')))) {
      const isAbstract = this.eatWord('abstract');
      this.next();
      const typeParams = this.is('<') ? this.typeParams() : null, params = this.typeFnParams(), typeAnnotation = this.returnType(true);
      return { type: 'TsConstructorType', span: this.span(at), params, typeParams, typeAnnotation, isAbstract };
    }
    const checkType = this.union();
    if (this.noCond || this.nl || !this.eatWord('extends')) return checkType;
    const extendsType = this.with({ noCond: true }, () => this.type());
    this.expect('?');
    const [trueType, falseType] = this.with({ noCond: false }, () => { const a = this.type(); this.expect(':'); return [a, this.type()]; });
    return { type: 'TsConditionalType', span: this.span(at), checkType, extendsType, trueType, falseType };
  }
  mayBeTypeParams() {
    if (this.is(')') || this.is('...') || this.is('{') || this.is('[')) return true;
    return this.tok === NAME && this.peek(() => this.is(':') || this.is(',') || this.is('?') || this.is('=') || (this.is(')') && this.peek(() => this.is('=>'))));
  }
  functionType(at) {
    const typeParams = this.is('<') ? this.typeParams() : null, params = this.typeFnParams();
    if (!this.is('=>')) this.fail(`Expected '=>', got ${this.what()}`);
    const typeAnnotation = this.returnType(true);
    return { type: 'TsFunctionType', span: this.span(at), params, typeParams, typeAnnotation };
  }
  union() { return this.joined('|', 'TsUnionType', () => this.joined('&', 'TsIntersectionType', () => this.typeOperator())); }
  joined(op, type, part) {
    const at = this.start, first = this.eat(op), one = part();
    if (!this.is(op)) return first ? { type, span: this.span(at), types: [one] } : one;
    const types = [one];
    while (this.eat(op)) types.push(part());
    return { type, span: this.span(at), types };
  }
  typeOperator() {
    const at = this.start;
    if (this.tok === NAME && !this.escaped) {
      const op = this.val;
      if ((op === 'keyof' || op === 'unique' || op === 'readonly') && this.peek(() => !this.nl && (this.tok !== OP || ['(', '[', '{', '<', '-'].includes(this.val)) && this.tok !== END && !this.isWord('extends') && !this.isWord('as'))) {
        this.next();
        const typeAnnotation = this.typeOperator();
        return { type: 'TsTypeOperator', span: this.span(at), op, typeAnnotation };
      }
      if (op === 'infer' && this.peek(() => this.tok === NAME && !RESERVED.has(this.val))) {
        this.next();
        const from = this.start, name = this.ident();
        const nameSpan = this.span(from);
        const constraint = !this.isWord('extends') ? null : this.attempt(() => {
          this.next();
          const t = this.with({ noCond: true }, () => this.type());
          if (!this.noCond && this.is('?')) this.fail('a conditional type');
          return t;
        });
        return { type: 'TsInferType', span: this.span(at), typeParam: { type: 'TsTypeParameter', span: nameSpan, name, in: false, out: false, const: false, constraint, default: null } };
      }
    }
    let t = this.typePrimary(at);
    while (this.is('[') && !this.nl) {
      this.next();
      if (this.eat(']')) { t = { type: 'TsArrayType', span: this.span(at), elemType: t }; continue; }
      const indexType = this.with({ noCond: false }, () => this.type());
      this.expect(']');
      t = { type: 'TsIndexedAccessType', span: this.span(at), readonly: false, objectType: t, indexType };
    }
    return t;
  }
  typePrimary(at) {
    const literal = (x) => ({ type: 'TsLiteralType', span: this.span(at), literal: x });
    switch (this.tok) {
      case STR: { const x = this.text(); return literal(x); }
      case NUM: case BIG: { const x = this.num(); return literal(x); }
      case TPL: { const [types, quasis] = this.template(() => this.with({ noCond: false }, () => this.type())); return literal({ type: 'TemplateLiteral', span: this.span(at), types, quasis }); }
      case OP:
        if (this.val === '-') { this.next(); if (this.tok !== NUM && this.tok !== BIG) this.fail('Expected a number'); const x = this.num('-'); return literal(x); }
        if (this.val === '(') { this.next(); const typeAnnotation = this.with({ noCond: false }, () => this.type()); this.expect(')'); return { type: 'TsParenthesizedType', span: this.span(at), typeAnnotation }; }
        if (this.val === '[') return this.tuple(at);
        if (this.val === '{') {
          if (this.peek(() => this.isMapped())) return this.mapped(at);
          const members = this.members();
          return { type: 'TsTypeLiteral', span: this.span(at), members };
        }
        break;
      case NAME: {
        const w = this.val;
        if (this.escaped) return this.typeReference(at);
        if (w === 'this') { this.next(); return { type: 'TsThisType', span: this.span(at) }; }
        if (w === 'true' || w === 'false') { this.next(); return literal({ type: 'BooleanLiteral', span: this.span(at), value: w === 'true' }); }
        if (w === 'typeof') {
          this.next();
          const exprName = this.isWord('import') ? this.importType(this.start) : this.entity(), typeArguments = !this.nl && this.split('<') ? this.typeArgs() : null;
          return { type: 'TsTypeQuery', span: this.span(at), exprName, typeArguments };
        }
        if (w === 'import') return this.importType(at);
        if (KEYWORD_TYPES.has(w) && !this.peek(() => this.is('.'))) { this.next(); return { type: 'TsKeywordType', span: this.span(at), kind: w }; }
        if (RESERVED.has(w)) break;
        return this.typeReference(at);
      }
    }
    this.fail('Expected a type');
  }
  typeReference(at) {
    const typeName = this.entity(), typeParams = !this.nl && this.split('<') ? this.typeArgs() : null;
    return { type: 'TsTypeReference', span: this.span(at), typeName, typeParams };
  }
  importType(at) {
    this.next();
    this.expect('(');
    const argument = this.text();
    let attributes = null;
    if (this.eat(',') && this.is('{')) { attributes = this.object(this.start); this.eat(','); }
    this.expect(')');
    let qualifier = null;
    if (this.eat('.')) qualifier = this.entity();
    const typeArguments = !this.nl && this.split('<') ? this.typeArgs() : null;
    return { type: 'TsImportType', span: this.span(at), argument, qualifier, typeArguments, attributes };
  }
  tuple(at) {
    const elemTypes = [];
    this.next();
    this.with({ noCond: false }, () => {
      while (!this.is(']')) {
        const from = this.start;
        let label = null, ty, dots = null;
        const s = this.save();
        if (this.eat('...')) dots = this.span(from);
        const nameAt = this.start;
        if (this.tok === NAME && this.peek(() => this.is(':') || (this.is('?') && this.peek(() => this.is(':'))))) {
          label = { ...this.anyName('id'), typeAnnotation: null };
          if (this.eat('?')) { label.optional = true; label.span = this.span(nameAt); }
          this.expect(':');
          if (dots) label = { type: 'RestElement', span: { start: dots.start, end: this.span(from).end }, rest: dots, argument: label, typeAnnotation: null };
          ty = this.type();
        } else {
          ty = this.type();
          if (dots) ty = { type: 'TsRestType', span: this.span(from), typeAnnotation: ty };
          else if (this.eat('?')) ty = { type: 'TsOptionalType', span: this.span(from), typeAnnotation: ty };
        }
        elemTypes.push({ type: 'TsTupleElement', span: this.span(from), label, ty });
        if (!this.eat(',')) break;
      }
    });
    this.expect(']');
    return { type: 'TsTupleType', span: this.span(at), elemTypes };
  }
  isMapped() {
    if (this.is('+') || this.is('-')) return true;
    if (this.isWord('readonly')) this.next();
    if (!this.eat('[') || this.tok !== NAME) return false;
    this.next();
    return this.isWord('in');
  }
  mapped(at) {
    const sign = (word) => {
      let s = null;
      if (this.is('+') || this.is('-')) { s = this.val; this.next(); }
      if (word === '?' ? this.eat('?') : this.eatWord(word)) return s || true;
      return s ? this.fail(`Expected '${word}'`) : null;
    };
    this.next();
    return this.with({ noCond: false }, () => {
      const readonly = sign('readonly');
      this.expect('[');
      const from = this.start, name = this.ident();
      this.expectWord('in');
      const constraint = this.type(), typeParam = { type: 'TsTypeParameter', span: this.span(from), name, in: false, out: false, const: false, constraint, default: null };
      const nameType = this.eatWord('as') ? this.type() : null;
      this.expect(']');
      const optional = sign('?'), typeAnnotation = this.eat(':') ? this.type() : null;
      if (!this.eat(';')) this.eat(',');
      this.expect('}');
      return { type: 'TsMappedType', span: this.span(at), readonly, typeParam, nameType, optional, typeAnnotation };
    });
  }
  members() {
    const out = [];
    this.expect('{');
    this.with({ noCond: false }, () => { while (!this.is('}')) out.push(this.typeMember()); });
    this.expect('}');
    return out;
  }
  memberEnd() { if (!this.eat(';') && !this.eat(',') && !this.is('}') && !this.nl) this.fail(`Expected ';', got ${this.what()}`); }
  // [a: string]: T
  indexSignature(at, readonly, isStatic) {
    this.expect('[');
    const p = { ...this.ident(), typeAnnotation: null };
    if (!this.is(':')) this.fail("Expected ':'");
    p.typeAnnotation = this.annotation();
    p.span = { start: p.span.start, end: p.typeAnnotation.span.end };
    this.expect(']');
    const typeAnnotation = this.is(':') ? this.annotation() : null;
    this.memberEnd();
    return { type: 'TsIndexSignature', params: [p], typeAnnotation, readonly, static: isStatic, span: this.span(at) };
  }
  typeMember() {
    const at = this.start;
    if (this.is('(') || this.is('<') || (this.isWord('new') && this.peek(() => this.is('(') || this.is('<')))) {
      const made = this.eatWord('new'), typeParams = this.is('<') ? this.typeParams() : null, params = this.typeFnParams(), typeAnnotation = this.is(':') ? this.returnType() : null;
      this.memberEnd();
      return { type: made ? 'TsConstructSignatureDeclaration' : 'TsCallSignatureDeclaration', span: this.span(at), params, typeAnnotation, typeParams };
    }
    let readonly = false, kind = '';
    if (this.isWord('readonly') && this.peek(() => !this.keyEnds() && !this.nl)) { readonly = true; this.next(); }
    if ((this.isWord('get') || this.isWord('set')) && this.peek(() => !this.keyEnds() && !this.nl)) { kind = this.val; this.next(); }
    if (this.is('[')) { const s = this.attempt(() => this.indexSignature(at, readonly, false)); if (s) return s; }
    const computed = this.is('[');
    let key = this.propName();
    if (computed) key = key.expression;
    else if (key.type === 'Identifier') key = { type: 'Identifier', span: key.span, ctxt: 0, value: key.value, optional: false };
    if (kind === 'get') { this.expect('('); this.expect(')'); const typeAnnotation = this.is(':') ? this.annotation() : null; this.memberEnd(); return { type: 'TsGetterSignature', span: this.span(at), key, computed, typeAnnotation }; }
    if (kind === 'set') { const [param] = this.typeFnParams(); if (this.is(':')) this.annotation(); this.memberEnd(); return { type: 'TsSetterSignature', span: this.span(at), key, computed, param }; }
    const optional = this.eat('?');
    if (this.is('(') || this.is('<')) {
      const typeParams = this.is('<') ? this.typeParams() : null, params = this.typeFnParams(), typeAnn = this.is(':') ? this.returnType() : null;
      this.memberEnd();
      return { type: 'TsMethodSignature', span: this.span(at), key, computed, optional, params, typeAnn, typeParams };
    }
    const typeAnnotation = this.is(':') ? this.annotation() : null;
    this.memberEnd();
    return { type: 'TsPropertySignature', span: this.span(at), readonly, key, computed, optional, typeAnnotation };
  }

  // ---- JSX
  jsxWord() {                                      // a name may have - in it
    if (this.tok !== NAME) this.fail(`Expected a JSX name, got ${this.what()}`);
    const at = this.start;
    let e = this.end;
    while (this.src[e] === '-' || isPart(this.src.charCodeAt(e))) e++;
    const value = this.src.slice(at, e) === this.val ? this.val : this.escaped ? this.val : this.src.slice(at, e);
    this.set(NAME, value, e);
    this.next();
    return [at, value];
  }
  jsxName(element) {
    const [at, value] = this.jsxWord();
    if (this.eat(':')) {
      const name = this.key(...this.jsxWord());
      return { type: 'JSXNamespacedName', span: this.span(at), namespace: this.key(at, value, at + value.length), name };
    }
    if (!element) return this.key(at, value);
    let n = this.id(at, value);
    while (this.eat('.')) { const property = this.key(...this.jsxWord()); n = { type: 'JSXMemberExpression', span: this.span(at), object: n, property }; }
    return n;
  }
  entities(s) {
    return s.includes('&') ? s.replace(/&(?:#(\d+)|#[xX]([\da-fA-F]+)|(\w+));/g, (all, dec, hex, name) => {
      if (name) return ENTITIES[name] ? String.fromCodePoint(ENTITIES[name]) : all;
      const n = dec ? parseInt(dec, 10) : parseInt(hex, 16);
      return n <= 0x10ffff ? String.fromCodePoint(n) : all;
    }) : s;
  }
  // child: one among others, so what is after its last > (this.after) is text, not tokens
  element(child) {
    const at = this.start;
    this.next();
    if (this.is('>')) {
      const opening = { type: 'JSXOpeningFragment', span: this.span(at, this.end) }, [children, from] = this.children();
      if (!this.is('>')) this.fail('Expected corresponding closing tag for JSX fragment');
      const end = this.after = this.end;
      if (!child) this.next();
      return { type: 'JSXFragment', span: this.span(at, end), opening, children, closing: { type: 'JSXClosingFragment', span: this.span(from, end) } };
    }
    const name = this.jsxName(true), typeArguments = this.ts && this.split('<') ? this.typeArgs() : null, attributes = [];
    while (!this.is('>') && !this.is('/')) {
      const from = this.start;
      if (this.eat('{')) {
        const dots = this.start;
        this.expect('...');
        const spread = this.span(dots), e = this.with({ noIn: false, inTest: false }, () => this.assign());
        this.expect('}');
        attributes.push({ type: 'SpreadElement', spread, arguments: e });
        continue;
      }
      const key = this.jsxName(false);
      let value = null;
      if (this.is('=')) value = this.attribute();
      attributes.push({ type: 'JSXAttribute', span: this.span(from), name: key, value });
    }
    const selfClosing = this.eat('/');
    if (!this.is('>')) this.fail(`Expected '>', got ${this.what()}`);
    let end = this.end, children = [], closing = null;
    const opening = { type: 'JSXOpeningElement', name, span: this.span(at, end), attributes, selfClosing, typeArguments };
    if (!selfClosing) {
      let from;
      [children, from] = this.children();
      const other = this.jsxName(true);
      if (!this.is('>') || flat(other) !== flat(name)) this.fail(`Expected corresponding JSX closing tag for <${flat(name)}>`);
      end = this.end;
      closing = { type: 'JSXClosingElement', span: this.span(from, end), name: other };
    }
    this.after = end;
    if (!child) this.next();
    return { type: 'JSXElement', span: this.span(at, end), opening, children, closing };
  }
  attribute() {                                    // at =
    const { src } = this;
    this.nl = false;
    this.skip();
    const at = this.pos, q = src[at];
    if (q === '"' || q === "'") {
      const e = src.indexOf(q, at + 1);
      if (e < 0) this.fail('Unterminated string constant', at);
      this.set(STR, '', e + 1);
      this.next();
      return { type: 'StringLiteral', span: this.span(at), value: this.alone(this.entities(src.slice(at + 1, e))), raw: src.slice(at, e + 1) };
    }
    this.next();
    if (this.is('{')) {
      this.next();
      if (this.is('}')) this.fail('JSX attributes must only be assigned a non-empty expression');
      const expression = this.with({ noIn: false, inTest: false }, () => this.expression());
      this.expect('}');
      return { type: 'JSXExpressionContainer', span: this.span(at), expression };
    }
    if (this.is('<')) return this.element();
    this.fail('JSX value should be either an expression or a quoted JSX text');
  }
  // After the > of an opening tag: what is up to </, which is gone past, and where that < is
  children() {
    const { src } = this, out = [];
    let i = this.end;
    for (;;) {
      const a = i;
      while (i < src.length && src[i] !== '<' && src[i] !== '{') { if (src[i] === '>' || src[i] === '}') this.fail(`Unexpected token \`${src[i]}\`. Did you mean \`${src[i] === '>' ? "{'>'}` or `&gt;" : "{'}'}` or `&rbrace;"}\`?`, i); i++; }
      if (i >= src.length) this.fail('Unterminated JSX contents', a);
      if (i > a) { const raw = src.slice(a, i); out.push({ type: 'JSXText', span: this.span(a, i), value: this.alone(this.entities(raw)), raw }); }
      this.pos = i;
      this.next();
      if (this.is('{')) {
        if (this.peek(() => this.is('}'))) {
          const end = this.peek(() => this.start);
          this.next();
          out.push({ type: 'JSXExpressionContainer', span: this.span(i, this.end), expression: { type: 'JSXEmptyExpression', span: this.span(end, end) } });
        } else {
          this.next();
          const dots = this.eat('...'), expression = this.with({ noIn: false, inTest: false }, () => this.expression());
          if (!this.is('}')) this.fail(`Expected '}', got ${this.what()}`);
          out.push({ type: dots ? 'JSXSpreadChild' : 'JSXExpressionContainer', span: this.span(i, this.end), expression });
        }
        i = this.end;
      } else {
        if (this.peek(() => this.is('/'))) { this.next(); this.next(); return [out, i]; }
        out.push(this.element(true));
        i = this.after;
      }
    }
  }
}
const flat = (n) => n.type === 'JSXMemberExpression' ? `${flat(n.object)}.${n.property.value}` : n.type === 'JSXNamespacedName' ? `${n.namespace.value}:${n.name.value}` : n.value;

function parse(src, { syntax = 'ecmascript', tsx = false, jsx = false, decorators = false } = {}, kind = true) {
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  const run = (module) => {
    const p = new Parser(src, { ts: syntax === 'typescript', jsx: syntax === 'typescript' ? tsx : jsx, decorators, module });
    let interpreter = null, from = -1;
    if (src.startsWith('#!', p.pos)) { let e = p.pos; while (e < src.length && !isBreak(src.charCodeAt(e))) e++; interpreter = src.slice(p.pos + 2, e); from = p.pos; p.pos = e; }
    p.end = p.pos;
    p.next();
    const at = from >= 0 ? from : p.tok === END ? 0 : p.start, body = p.statements(true);
    if (p.tok !== END) p.fail(`Unexpected token ${p.what()}`);
    return [{ type: module ? 'Module' : 'Script', span: p.span(at, Math.max(p.last, at)), body, interpreter }, p.esm];
  };
  try {
    if (kind === 'unknown') {
      try { const [tree, esm] = run(true); if (esm) return number(tree); } catch (e) { if (!(e instanceof Fail)) throw e; }
      return number(run(false)[0]);
    }
    return number(run(kind === true)[0]);
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    const before = src.slice(0, e.at), line = before.split('\n').length, column = e.at - before.lastIndexOf('\n');
    throw Object.assign(new SyntaxError(`${line}:${column}: ${e.text}`), { code: 'GenericFailure' });
  }
}

module.exports = { parse };
