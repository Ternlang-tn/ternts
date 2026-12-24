// md5 at every length around a block, and import() inside new Function
const { createHash } = require('crypto');
for (let i = 0; i < 200; i += i > 50 && i < 70 ? 1 : 7) console.log(i, createHash('md5').update('é' + 'x'.repeat(i)).digest('hex'));
new Function('x', 'return import(x)')('path').then((m) => console.log(typeof m.join));

{ const url = require('url'); for (const u of ['/a/b?x=1&y=2#h', '/', 'a.js', '/x', 'http://Host:81/p?q', 'https://u:p@h.com', '?q=1', '/a%20b?c=d', 'ws://localhost:3/']) { console.log(JSON.stringify({ ...url.parse(u) })); const q = url.parse(u, true); console.log(q.search, JSON.stringify({ ...q.query }), q.path); } }
