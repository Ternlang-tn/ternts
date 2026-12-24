// Which methods Object.keys and for...in show: programs copy them from one class to another (socket.io does).
const { Readable, Writable, Duplex, Transform } = require('stream'), show = (n, C, not = []) => console.log(n, Object.keys(C.prototype).filter((k) => !not.includes(k)).sort().join(' '));
console.log(Object.keys(require('events').prototype).join(' ')); show('Buffer', Buffer); show('ChildProcess', require('child_process').ChildProcess); show('Assert', require('assert').Assert); show('Stats', require('fs').Stats, ['_checkModeProperty']);
show('Readable', Readable); show('Writable', Writable, ['_writev']); show('Duplex', Duplex, ['_writev']); show('Transform', Transform); show('MessagePort', MessagePort); show('BroadcastChannel', BroadcastChannel); show('TextEncoder', TextEncoder); show('TextDecoder', TextDecoder);
const all = []; for (const k in Buffer.from('ab')) all.push(k); console.log(all.length, all.includes('constructor'), all.includes('readUInt8'));
