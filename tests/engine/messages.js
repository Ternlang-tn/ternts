// Messages between a parent and its forked child, in both forms, and what a Node on the other end makes of them.
const { fork } = require('child_process'), util = require('util');
if (process.argv[2] === 'child') {
  process.on('message', (m) => { if (m === 'end') process.disconnect(); else process.send(m); });
  process.on('internalMessage', (m) => process.send({ inside: m }));
  return;
}
const ring = { a: 1 }; ring.me = ring;
const both = [1, 'text', 'жук', true, null, { a: [1, { b: 2 }], text: 'ж'.repeat(3) }, 'x'.repeat(300000), [], { cmd: 'NODE_MINE', q: 1 }, { cmd: 'other' }];
const rich = [ring, new Map([[1, new Set(['a'])]]), new Date(5), { n: 10n }, { u: undefined }, Buffer.from('bytes'), new Uint16Array([1, 2]), /x/g, Object.assign(new RangeError('no'), { stack: 'S' }), [1, , 3], new Uint8Array(200000), NaN];
const short = (x) => util.inspect(x).slice(0, 200) + (x && x.length > 1000 ? x.length : '');
const run = (serialization, list, execPath) => new Promise((yes) => {
  const c = fork(__filename, ['child'], { serialization, execPath }); let i = 0;
  c.on('message', (m) => { console.log(serialization, short(m)); if (++i === list.length) c.send('end'); });
  c.on('disconnect', () => console.log('disconnect')); c.on('exit', (code) => { console.log('exit', code); yes(); });
  for (const m of list) c.send(m);
});
(async () => {
  try { fork(__filename, ['child'], { serialization: 'odd' }); } catch (e) { console.log(e.name, e.code, e.message); }
  await run(undefined, both); await run('advanced', [...both, ...rich]);
  await run('json', both, process.env.OTHER || process.execPath); await run('advanced', [...both, ...rich], process.env.OTHER || process.execPath);
  const c = fork(__filename, ['child']); for (const m of [ring, 10n]) try { c.send(m); } catch (e) { console.log(e.name, e.message.split('\n')[0]); } c.send('end'); await new Promise((yes) => c.on('exit', yes));
  const d = fork(__filename, ['child'], { serialization: 'advanced' }); try { d.send({ f() {} }); } catch (e) { console.log(e.name, e.message); } d.send('end');
})();
