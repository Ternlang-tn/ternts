// Maps, Sets and arrays that grow while there is much garbage: each size must be passed quickly (none may be collected at every step).
// Three grow at once: making room again for all of them must not fill what is made between two collections.
const grow = (n, make, add) => { const m = [make(), make(), make()]; let junk; const t = Date.now(); for (let i = 0; i < n; i++) { for (const x of m) add(x, i); junk = [i, { i }, 'x' + i]; } return Date.now() - t < 4000; };
for (const n of [3000, 5000, 20000, 40000, 60000, 70000, 140000]) console.log(n, grow(n, () => new Map(), (m, i) => m.set(i, i)), grow(n, () => new Set(), (m, i) => m.add('k' + i)), grow(n, () => [], (m, i) => m.push(i)), grow(n, () => ({}), (m, i) => { m['k' + i % 5000] = i; }));
