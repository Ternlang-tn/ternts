{
const re = () => /(a)(b)/g;
const g1 = async (code) => { let l = 'js'; for (const m of code.matchAll(re())) { if (m[2]) { l = m[2]; break; } } return { l }; };
const g2 = async (code) => { for (const m of [1, 2]) break; return { l: 1 }; };
const g3 = async (code) => { for (const m of code.matchAll(re())) break; return { l: 1 }; };
const g4 = (code) => { const it = code.matchAll(re()); return [it.next().value[0], it.return, typeof it[Symbol.iterator]]; };
const g5 = async (code) => { for (const m of code.matchAll(re())); return { l: 1 }; };
function* gen() { try { yield 1; yield 2; } finally { console.log('fin'); } }
const g6 = async () => { for (const m of gen()) break; return { l: 6 }; };
const g7 = async () => { const [a] = gen(); return { a }; };
function* w() { for (const m of gen()) break; return { l: 8 }; }
(async () => console.log(await g1('ab'), await g2('ab'), await g3('ab'), g4('ab'), await g5('ab'), await g6(), await g7(), w().next()))();
}
