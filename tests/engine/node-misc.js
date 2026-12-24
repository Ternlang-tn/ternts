class A {}; console.log(A.hasOwnProperty?.('a'), A.toString?.());
const p = { q: { r() { return this === p.q; } } }; console.log(p.q.r?.(), p?.q.r?.(), p.q?.['r']?.(), p.q.s?.(), p.z?.r(), p.z?.r?.());
const c = require('http2').constants; console.log(Object.keys(c).length, c.HTTP2_HEADER_AUTHORITY, c.HTTP2_HEADER_PATH, c.HTTP2_HEADER_X_FRAME_OPTIONS, c.HTTP2_METHOD_VERSION_CONTROL, c.HTTP_STATUS_OK, require('node:http2').constants === c);
const get = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), Symbol.toStringTag).get;
console.log(get.call(new Int16Array(1)), get.call(Buffer.alloc(1)), get.call([]), get.call({}));
console.log(Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'resizable').get.call(new ArrayBuffer(2)), Object.prototype.toString.call(new Uint8Array(1)));
class Plain {}; class Kid extends Plain { constructor() { super(); this.x = 1 } m() { return 1; } }
console.log(String(Plain)); console.log(String(Kid)); console.log(/^class\s/.test(Function.prototype.toString.call(class {})), Plain, Kid, [class {}]);
const here = () => { const o = {}, old = Error.prepareStackTrace; Error.prepareStackTrace = (e, s) => s; Error.captureStackTrace(o); const s = o.stack; Error.prepareStackTrace = old; return s; };
function caller() { const s = here(); return [typeof s[1].getFileName(), s[1].getFileName().endsWith('node-misc.js'), s[1].getLineNumber(), s[0].getFunctionName(), s[1].getFunctionName(), s[1].isEval(), s[1].isNative(), s[1].getColumnNumber() > 0]; }
console.log(caller());
function skip() { const o = { name: 'N', message: 'm' }; Error.captureStackTrace(o, skip); return o.stack.split('\n')[0] + (/at skip /.test(o.stack) ? ' seen' : ' skipped'); }
console.log(skip());
class Deep extends Error { constructor() { super('d'); Error.captureStackTrace(this, this.constructor); } }
console.log(new Deep().stack.split('\n')[0], /new Deep|at Deep/.test(new Deep().stack));
Error.stackTraceLimit = 0; console.log(new Error('z').stack); Error.stackTraceLimit = 10;
Error.prepareStackTrace = (e, s) => 'prepared ' + e.message + ' ' + (s.length > 0); console.log(new Error('q').stack); delete Error.prepareStackTrace;
console.log(new TextDecoder('utf-16be').decode(new Uint8Array([0, 97, 0, 98])), typeof MessagePort, typeof require('dgram').createSocket);
const ch = new MessageChannel(); ch.port1.on('message', (m) => { console.log('port1 got', m.a); ch.port1.close(); }); ch.port1.on('close', () => console.log('closed')); ch.port2.postMessage({ a: 1 });
const s = require('dgram').createSocket('udp4'); s.bind(() => { console.log('bound'); s.close(); });
console.log(['stream', 'zlib', 'http2', 'dgram', 'events', 'buffer'].every((m) => require('module').builtinModules.includes(m)), Buffer.from([1, 2, 3, 4]).readUint16BE(1), Buffer.alloc(2).writeUint8(1));
const dv = new DataView(new ArrayBuffer(8), 2); dv.setUint16(0, 258); console.log(dv.getUint16(0), dv.getUint16(0, true), dv.byteLength, dv.byteOffset, ArrayBuffer.isView(dv), Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength').get.call(dv), Object.prototype.toString.call(dv));
try { Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength').get.call({}); } catch (e) { console.log(e.name); }
const af = async () => {}, gf = function* () {}, agf = async function* () {}; const P = Object.getPrototypeOf;
console.log(P(af).constructor.name, P(gf).constructor.name, P(agf).constructor.name, typeof P(P(agf).prototype)[Symbol.asyncIterator], P(P(gf())) === P(gf).prototype, P(af) === Function.prototype, af instanceof Function, Object.prototype.toString.call(af), typeof agf().next, gf.call !== undefined);
P(af).constructor('a', 'return await a')(5).then((v) => console.log('made', v));
