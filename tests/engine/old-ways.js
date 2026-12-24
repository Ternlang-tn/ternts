// RegExp's own memory of what was found last, String's HTML, Date's setYear.
const all = () => ['$1', '$2', '$9', '$_', 'input', '$&', 'lastMatch', '$+', 'lastParen', '$`', 'leftContext', "$'", 'rightContext'].map((k) => RegExp[k]);
/(b+)(c)?(x)?/.test('aabbcdd'); console.log(all()); /zz/.test('abc'); console.log(RegExp.$1); 'one two'.replace(/(\w+) (\w+)/, '$2'); console.log(all()); 'k=v; l=w'.replace(/(\w)=(\w)/g, (m, a) => { return a; }); console.log(all());
'a-b-c'.match(/(-)(\w)/g); console.log(all()); /q/.exec('no q here'); console.log(all()); RegExp.$1 = 'x'; console.log(RegExp.$1 === '');
const y = /a/y; console.log('aab'.replace(y, 'x'), y.lastIndex, 'aab'.replace(y, 'x'), y.lastIndex, 'aab'.replace(y, 'x'), y.lastIndex);
for (const k of ['anchor', 'big', 'blink', 'bold', 'fixed', 'fontcolor', 'fontsize', 'italics', 'link', 'small', 'strike', 'sub', 'sup']) console.log('t<x>'[k]('a"b'), String.prototype[k].name, String.prototype[k].length, Object.getOwnPropertyDescriptor(String.prototype, k).enumerable);
const d = new Date(Date.UTC(2000, 5, 5, 12)); d.setYear(99); console.log(d.getFullYear()); d.setYear(2010); console.log(d.getFullYear(), d.setYear(NaN), d.getYear());
