// indexOf and includes on arrays of all kinds
const o = {}, s = Symbol(), a = [1, 2.5, 'a' + 'b', NaN, , undefined, null, o, s, 10n, -0, true, 3e9, '', 'xy'.repeat(20)]; a.push(a);
const seek = [1, 1.0, 2.5, 'ab', 'a', NaN, undefined, null, o, {}, s, Symbol(), 10n, 11n, 0, -0, true, false, 3e9, '', 'xyxy'.repeat(10), '1', a];
for (const v of seek) console.log(a.indexOf(v), a.includes(v), a.indexOf(v, 4), a.includes(v, -3), a.indexOf(v, 99), a.includes(v, -99), a.indexOf(v, NaN), a.lastIndexOf(v));
let n = 0; const words = Array.from({ length: 200 }, (_, i) => 'w' + i), nums = words.map((_, i) => i * 1.5); for (let i = 0; i < 3000; i++) n += words.indexOf('w' + i % 250) + nums.indexOf(i % 300) + words.includes('w' + i % 400); console.log(n);
const shrink = [1, 2, 3]; console.log(shrink.includes(undefined, { valueOf() { shrink.length = 0; return 0; } })); const sh2 = [1, 2, 3]; console.log(sh2.indexOf(3, { valueOf() { sh2.length = 1; return 0; } }));
console.log([].indexOf.call({ length: 3, 1: 'q' }, 'q'), [].includes.call('abc', 'b'), new Array(5).indexOf(undefined), new Array(5).includes(undefined), (function () { return [].indexOf.call(arguments, 2); })(1, 2), new Proxy([1, 2], {}).indexOf(2));
try { [1].indexOf(1, { valueOf() { throw new Error('stop'); } }); } catch (e) { console.log(e.message); }
// what a hole inherits
Array.prototype[1] = 'up'; Object.defineProperty(Array.prototype, 2, { get() { return this.length; }, configurable: true }); console.log([0, , , 3].indexOf('up'), [0, , , 3].includes(4), [0, , , 3].indexOf(undefined), [0, , , , 5].includes(undefined), [0, , , , 5].indexOf(undefined)); delete Array.prototype[1]; delete Array.prototype[2];
