// an array that grows past what one small collection allows for, while others come and go
const a = []; let n = 0;
for (let i = 0; i < 3000000; i++) a.push(i);
for (let i = 0; i < a.length; i += 7) { a[i] = { i }; n += [i, i + 1].length; }
a.length = 100000; for (let i = 0; i < 200000; i++) a.push('x' + (i & 7));
let s = 0; for (let i = 0; i < a.length; i++) s += typeof a[i] === 'object' ? a[i].i : typeof a[i] === 'string' ? a[i].length : a[i];
console.log(a.length, n, s, a[7].i, a[299999]);
