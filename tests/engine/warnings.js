// Warnings: what emitWarning takes, who hears of them, and what each option of the command line does to the printing.
const { spawnSync } = require('child_process'), fs = require('fs'), dir = fs.mkdtempSync(require('os').tmpdir() + '/warn-'), own = /[/\\]node(\.exe)?$/.test(process.execPath) ? [] : ['--node', dir, process.execPath];     // (how this engine is told that Node's options follow)
if (process.argv[2] === 'child') child(); else for (const a of [[], ['--no-warnings'], ['--no-deprecation'], ['--throw-deprecation'], ['--disable-warning=DEP9'], ['--disable-warning=My', '--disable-warning=DeprecationWarning'], ['--trace-warnings'], { NODE_NO_WARNINGS: '1' }, { NODE_OPTIONS: '--no-warnings' }]) {
  const r = spawnSync(process.execPath, [...own, ...Array.isArray(a) ? a : [], __filename, 'child'], { env: { ...process.env, ...Array.isArray(a) ? {} : a }, encoding: 'utf8' });
  console.log('==', a, r.status); console.log(r.stdout); console.log(r.stderr.replace(/\(node:\d+\)/g, '(node:P)').replace(/`[\w.-]+ --/g, '`node --').split('\n').filter((l) => /^\S*\(|^more/.test(l)).join('\n'));
}
fs.rmSync(dir, { recursive: true });
function child() {
  process.emitWarning('a');process.emitWarning('b','DeprecationWarning','DEP9');process.emitWarning('c','DeprecationWarning');
  process.on('warning',(w)=>console.log('got',w.name,w.code,w.detail)); process.emitWarning('d',{type:'My',code:'C1',detail:'more'}); process.emitWarning(new RangeError('own'));
  for(const a of [[],[5],['a',5],['a','b',5],['a',null],['a',[]]]) try{process.emitWarning(...a);console.log('ok')}catch(e){console.log(e.code,e.message)}
  console.log(process.listenerCount('warning'),process.listeners('warning').map(f=>f.name),process.emitWarning.length,process.noDeprecation,process.traceDeprecation,process.throwDeprecation);
  new Buffer(3); require('util').deprecate(()=>{},'old one','DEP77')();
}
