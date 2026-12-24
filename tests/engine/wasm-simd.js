// Every vector operation of WebAssembly on awkward lanes, in small modules made here, and what is refused.
const KINDS = 'lllllllllllskfbppppppxxrxxrxrxrxrxrbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbubbbbetmmmmnnnnlluuuuuttbbuuuuhhhbbbbbbuubbbbubuuuuuubttbbuuuuhhhbbbbbbubbbbb-bbbbbuu-tt--uuuuhhhb--b---bbbbbb-bbbbuu-tt--uuuuhhhb--b---bbbbbbbbbbbuu-ubbbbbbbbuu-ubbbbbbbbuuuuuuuu';
const leb = (n) => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; }, sleb = (n) => { const o = []; for (;;) { const b = n & 127; n >>= 7; if (n === 0 && !(b & 64) || n === -1 && b & 64) { o.push(b); return o; } o.push(b | 128); } };
const sec = (id, b) => [id, ...leb(b.length), ...b], vec = (l) => [...leb(l.length), ...l.flat()], V = 0x7b, I = 0x7f;
const module_ = (body, locals = [], globals = []) => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, ...sec(1, vec([[0x60, 0, 0]])), ...sec(3, vec([[0]])), ...sec(5, vec([[1, 1, 1]])), ...sec(6, vec(globals)), ...sec(7, vec([[1, 109, 2, 0], [1, 102, 0, 0]])), ...sec(10, vec([(() => { const b = [...vec(locals.map((t) => [1, t])), ...body, 0x0b]; return [...leb(b.length), ...b]; })()]))]);
const at = (n) => [0x41, ...sleb(n)], load = (n) => [...at(n), 0xfd, 0, 0, 0], op = (n) => [0xfd, ...leb(n)], laneType = (n) => n < 21 ? [0, 0, 0, 1, 2, 3][n - 15] : [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 3, 3][n - 21];
const store = [[0x36, 0, 0], [0x37, 0, 0], [0x38, 0, 0], [0x39, 0, 0], [0xfd, 11, 0, 0]], loads = [[0x28, 0, 0], [0x29, 0, 0], [0x2a, 0, 0], [0x2b, 0, 0]];
const f = new Float32Array([1.5, -2.5, NaN, 3e9]), g = new Float64Array([-0.5, 1e300]), h = new Float32Array([-0, Infinity, -7.5, 0.5]), k = new Float64Array([NaN, -3e9]);
const inputs = [new Uint8Array([0, 1, 127, 128, 255, 254, 2, 3, 0, 0, 0, 128, 255, 255, 255, 127]), new Uint8Array([255, 1, 128, 128, 1, 200, 17, 31, 0, 128, 0, 128, 0, 0, 0, 128]), f, g, h, k, new Uint8Array(16), new Uint8Array(16).fill(255), new Uint16Array([32767, 32768, 65535, 1, 0, 300, 65000, 128]), new Float32Array([0, 1, NaN, -1e10])].map((x) => new Uint8Array(x.buffer));
const floats = (n) => n >= 103 && n <= 106 || n === 94 || n >= 224 && n <= 235 || n >= 250 && n <= 251 || n === 19 || n === 31 || n === 32 ? 4 : n === 95 || n >= 236 && n <= 247 || n >= 254 || n === 20 || n === 33 || n === 34 || n === 116 || n === 117 || n === 122 || n === 148 ? 8 : 0;
const hex = (b, z) => { const c = b.slice(); if (z) { const a = z === 4 ? new Float32Array(c.buffer) : new Float64Array(c.buffer); for (let i = 0; i < a.length; i++) if (a[i] !== a[i]) a[i] = NaN; } return Buffer.from(c).toString('hex'); };
for (let n = 0; n < 256; n++) {
  const kind = KINDS[n], shapes = [];                                  // the code, with the operands at 0, 16 and 32 and the result at 64
  if (kind === '-') { shapes.push([]); }
  else if (kind === 'l') shapes.push([...at(64), ...at(3), ...op(n), 0, 1, ...store[4]]);
  else if (kind === 's') shapes.push([...at(61), ...load(0), ...op(n), 0, 3]);
  else if (kind === 'm') for (const l of [0, 1]) shapes.push([...at(64), ...at(1), ...load(16), ...op(n), 0, 2, l, ...store[4]]);
  else if (kind === 'n') for (const l of [0, 1]) shapes.push([...at(60), ...load(16), ...op(n), 0, 4, l]);
  else if (kind === 'k') shapes.push([...at(64), ...op(n), ...inputs[0], ...store[4]]);
  else if (kind === 'f') shapes.push([...at(64), ...load(0), ...load(16), ...op(n), 0, 31, 1, 30, 16, 15, 7, 7, 8, 9, 24, 25, 2, 3, 4, 5, ...store[4]]);
  else if (kind === 'p') shapes.push([...at(64), ...at(5), ...loads[laneType(n)], ...op(n), ...store[4]]);
  else if (kind === 'x') for (const l of [0, 1]) shapes.push([...at(64), ...load(0), ...op(n), l, ...store[laneType(n)]]);
  else if (kind === 'r') for (const l of [0, 1]) shapes.push([...at(64), ...load(0), ...at(16), ...loads[laneType(n)], ...op(n), l, ...store[4]]);
  else if (kind === 'h') for (const s of [0, 1, 7, 33, 255]) shapes.push([...at(64), ...load(0), ...at(s), ...op(n), ...store[4]]);
  else if (kind === 't') shapes.push([...at(64), ...load(0), ...op(n), ...store[0]]);
  else shapes.push([...at(64), ...load(0), ...(kind === 'b' || kind === 'e' ? load(16) : []), ...(kind === 'e' ? load(32) : []), ...op(n), ...store[4]]);
  let out = '';
  for (const s of shapes) {
    let m; try { m = new WebAssembly.Module(module_(s.length ? s : op(n))); } catch (e) { out += /invalid|Invalid/.test(e.message) ? 'refused' : e.message; continue; }
    for (let i = 0; i < inputs.length; i++) for (let j = 0; j < (kind === 'b' || kind === 'e' ? inputs.length : 1); j++) {
      const e = new WebAssembly.Instance(m).exports, b = new Uint8Array(e.m.buffer); b.set(inputs[i], 0); b.set(inputs[(i + j + 1) % inputs.length], 16); b.set(inputs[(i + 3) % inputs.length], 32); e.f(); out += hex(b.slice(64, 80), floats(n));
    }
  }
  console.log(n, kind, out.length > 400 ? require('crypto').createHash('md5').update(out).digest('hex') : out);
}
// vectors in locals, globals, blocks, branches, calls and select, with one's old value still wanted
const run = (name, ...a) => { try { const e = new WebAssembly.Instance(new WebAssembly.Module(module_(...a)), {}).exports, b = new Uint8Array(e.m.buffer); inputs.slice(0, 3).forEach((x, i) => b.set(x, i * 16)); e.f(); console.log(name, Buffer.from(b.slice(64, 112)).toString('hex')); } catch (e) { console.log(name, e.name, e.message.replace(/(found|on the stack).*/, "")); } };
run('locals', [...load(0), 0x21, 0, 0x20, 0, 0x20, 0, 0x20, 1, ...load(16), 0x21, 0, ...op(81), 0x21, 1, 0x21, 1, ...at(64), 0x20, 1, ...store[4], ...at(80), 0x20, 0, ...store[4]], [V, V]);
run('globals', [...at(64), 0x23, 0, ...store[4], ...load(16), 0x24, 1, ...at(80), 0x23, 1, ...store[4], ...at(96), 0x23, 2, ...store[4]], [], [[V, 0, ...op(12), ...inputs[0], 0x0b], [V, 1, ...op(12), ...inputs[1], 0x0b], [V, 0, 0x23, 0, 0x0b]]);
run('block', [...at(64), 0x02, V, ...load(0), ...load(16), ...at(1), 0x0d, 0, 0x1a, 0x0b, ...store[4]]);
run('if', [...at(64), ...at(0), 0x04, V, ...load(0), 0x05, ...load(32), 0x0b, ...store[4]]);
for (const c of [0, 1]) run('select ' + c, [...at(64), ...load(0), ...load(16), ...at(c), 0x1b, ...store[4], ...at(80), ...load(0), ...load(16), ...at(c), 0x1c, 1, V, ...store[4]]);
run('i32 on a vector', [...load(0), 0x45, 0x1a]); run('vector on i32', [...at(1), ...load(0), ...op(110), 0x1a]); run('one operand', [...load(0), ...op(110), 0x1a]); run('lane', [...load(0), ...op(21), 16, 0x1a]); run('shuffle', [...load(0), ...load(0), ...op(13), ...new Array(16).fill(32), 0x1a]);
run('alignment', [...at(0), 0xfd, 0, 5, 0, 0x1a]); run('past the end', [...at(65521), 0xfd, 0, 0, 0, 0x1a]); run('store past the end', [...at(65535), ...load(0), 0xfd, 89, 0, 0, 1]); run('far', [...at(-1), 0xfd, 92, 0, 255, 255, 255, 255, 15, 0x1a]);
{ const pass = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, ...sec(1, vec([[0x60, 1, V, 1, V]])), ...sec(2, vec([[1, 97, 1, 98, 0, 0]])), ...sec(6, vec([[V, 1, ...op(12), ...inputs[0], 0x0b]])), ...sec(7, vec([[1, 102, 0, 0], [1, 103, 3, 0]]))])), e = new WebAssembly.Instance(pass, { a: { b: () => 1 } }).exports;
  for (const w of [() => e.f(1), () => e.g.value, () => { e.g.value = 1; }, () => e.g.valueOf(), () => new WebAssembly.Global({ value: 'v128' }, 1)]) try { console.log(w()); } catch (x) { console.log(x.name, x.message); } }
