// The built-ins written in the library present themselves as native, as libraries test.
for (const n of ['Map', 'Set', 'WeakMap', 'Promise', 'DataView', 'Date', 'Function', 'Uint8Array', 'WeakRef']) console.log(String(globalThis[n]));
console.log(String(Date.prototype.getTime), Function.prototype.toString.call(Promise.prototype.then));
function mine(a) { return a; }
class Own extends Map { x() {} }
console.log(String(mine), String(Own), String((x) => x * 2), String({ m() { return 1; } }.m));
