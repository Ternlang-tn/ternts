// Errors a thread ends with, as the thread that made it gets them.
const out = [];
const { Worker } = require('worker_threads');
for (const c of ["class My extends TypeError { get z() { return 1; } } My.prototype.name = 'Mine'; const e = new My('m'); e.k = 2; Object.defineProperty(e, 'hid', { value: 3 }); e.f = () => 1; throw e", "class My extends TypeError {}; throw new My('m')", "const e = new Error('m'); e.name = 'Zed'; throw e", "const e = new RangeError('m', { cause: new TypeError('c') }); throw e", "throw { a: 1 }", "class A extends Error { constructor() { super('q'); this.name = 'A'; this.o = { a: 1 }; } } throw new A", "throw new AggregateError([new Error('i')], 'ag')"]) new Worker(c, { eval: true }).on('error', (e) => out.push([c, '=>', e.constructor?.name, e.name, e.message, Object.getOwnPropertyNames(e).join(), e.k, e.hid, e.z, e.cause?.message, typeof e.stack, Object.prototype.toString.call(e)].join(' ')));
process.on('exit', () => console.log(out.sort().join('\n')));
