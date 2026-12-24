const log = []; const p = (x) => log.push(x);
(async () => { p(1); await 0; p(2); for await (const x of (async function* () { yield 1; await 0; yield 2; })()) p('a' + x); try { await (async () => { throw new TypeError('t'); })(); } catch (e) { p(e.name); } finally { p('fin'); } return 'r'; })().then(p);
Promise.resolve().then(() => p('m1')).then(() => p('m2')); queueMicrotask(() => p('q')); setTimeout(() => p('t0'), 0); setTimeout(() => p('t10'), 10); process.nextTick(() => p('nt'));
Promise.allSettled([1, Promise.reject(2)]).then((r) => p(JSON.stringify(r))); Promise.race([new Promise((r) => setTimeout(r, 5, 'slow')), 'fast']).then(p); Promise.any([Promise.reject(1), 3]).then(p);
class A { async m() { return this.x; } x = 4; static async *g() { yield* [1, 2]; } } new A().m().then(p); (async () => { for await (const v of A.g()) p('g' + v); })();
const lazy = async (a, { b } = { b: 2 }) => { const r = await Promise.all([a, b].map(async (x) => x * 2)); return r; }; lazy(1).then((r) => p(r.join()));
new Promise((_, n) => n(new Error('caught'))).catch((e) => p(e.message)).finally(() => p('done'));
setTimeout(() => console.log(log.sort().join('\n')), 40);
