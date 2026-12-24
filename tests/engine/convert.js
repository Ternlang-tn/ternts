// Operators that ask an object what it is worth: its method runs above the registers in use.
const obj = (v) => ({ valueOf() { let a = 1, b = 2, c = 3, d = 4, e = [a, b, c, d]; return v + 0 * e.length; } });
const text = { toString() { const q = [9, 8, 7].map((x) => x + 1); return "" + q.length; } };
function every(o, k) {
  let kept = "kept", out = [], again = () => kept;
  out.push(o < 3, o <= 3, o > 3, o >= 3, o - 1, o & 1, o == 3, o != 3, -o, ~o, +o, o + 1, o + o, o * 2, o < k, o == k);
  let i = o; i++; let j = o; --j;
  const holder = { 3: "x" };
  out.push(i, j, o in holder, holder[o], kept, again());
  return out.join();
}
for (const o of [obj(3), obj(2.5), text, [3], []]) console.log(every(o, 5));
function fails() {
  const o = { valueOf() { throw new Error("no value"); } }, out = [];
  for (const f of [() => o < 1, () => o >= 1, () => o - 1, () => o & 1, () => ~o, () => o == 1, () => -o])
    try { f(); } catch (e) { out.push(e.message, e.stack.split("\n").length > 2); }
  return out.join();
}
console.log(fails());
