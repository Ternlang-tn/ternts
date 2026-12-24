// What a program that dies of an error says: the line, the error with all it carries, where an 'error' event was sent.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), dir = fs.realpathSync(fs.mkdtempSync(path.join(require('os').tmpdir(), 'fatal-')));
const program = (name, text) => {
  const f = path.join(dir, name); fs.writeFileSync(f, text); const r = spawnSync(process.execPath, [f], { encoding: 'utf8' });
  console.log(`== ${name} ${r.status}\n${r.stdout}${r.stderr.replaceAll(dir, 'DIR').replace(/Timeout\._onTimeout \((.*)\)/, '$1').split('\n').filter((l) => !/^ +at .*node:|^ *at async|^ {4}\[?\.\.\. /.test(l)).join('\n')}`);
};
program('native.js', "\tconst a = null;\n\tif (1) { a.b.c = 1; }");
program('thrown.js', "function f(x) {\n  throw Object.assign(new TypeError(x), { code: 'E_X', list: [1, 2] });\n}\nf('boom');");
program('rejected.js', "Promise.reject(new Error('later', { cause: new RangeError('why') }));");
program('named.js', "class Mine extends Error { constructor(m) { super(m); this.name = 'Mine'; this.extra = { a: 1 }; } }\nsetTimeout(() => {\n  throw new Mine('m'); });");
program('exits.js', "process.on('exit', (c) => console.log('exit', c, process.exitCode)); throw new Error('x');");
program('handled.js', "process.on('uncaughtException', (e, from) => { console.log(e.message, from); process.exitCode = 3; }); Promise.reject(new Error('a')); setTimeout(() => { throw new Error('b'); }, 5);");
for (const r of ["[1]", "'hi'", "() => 1", "new Map()", "null", "undefined", "Symbol('q')", "new (class A {})()", "new Date(0)", "/a/g", "{ message: 'm' }"]) program('reason.js', `process.on('uncaughtException', (e) => console.log(e.name, e.code, e.message.slice(178), e.stack.split('\\n')[0].slice(0, 40))); Promise.reject(${r});`);
fs.rmSync(dir, { recursive: true });
