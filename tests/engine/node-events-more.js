const events = require('events'), util = require('util');
const e = new events.EventEmitter();
e.on(events.errorMonitor, (x) => console.log('saw', x.message)); e.on('error', (x) => console.log('got', x.message)); e.emit('error', new Error('bad'));
console.log(e.getMaxListeners(), e.setMaxListeners(3).getMaxListeners());
class P { toString() { return 'mine'; } }
console.log(util.format('%s|%s|%s|%s', { a: [1, { b: 2 }] }, [1, [2, [3]]], new P(), new Map([[1, {}]])));
const old = util.deprecate((x) => x + 1, 'old is old', 'DEP_X'); process.on('warning', (w) => console.log(w.name, w.code, w.message));
console.log(old(1), old(2));
(async () => {
  setTimeout(() => { e.emit('n', 1); e.emit('n', 2); }, 1); let k = 0;
  for await (const v of events.on(e, 'n')) { console.log(v); if (++k === 2) break; }
  console.log(e.listenerCount('n'), e.listenerCount('error'));
  setTimeout(() => e.emit('error', new Error('stop')), 1);
  try { for await (const v of events.on(e, 'n')) console.log(v); } catch (x) { console.log('threw', x.message); }
})();
