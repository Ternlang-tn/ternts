// `stack`: a getter whose first line is made when first looked at; what it says of calls; and errors as inspect shows them.
{const h=(e)=>e.stack.split('\n')[0];
let e=new Error('a');e.message='b';e.name='N';console.log(h(e));
e=new Error('a');h(e);e.message='b';console.log(h(e));
class B extends Error{constructor(m){super(m);this.name='B'}};console.log(h(new B('m')));
class C extends Error{constructor(m){super(m);this.code='X'}};C.prototype.name='Cx';console.log(h(new C('m')));
const o={name:'O',message:'q'};Error.captureStackTrace(o);o.message='z';console.log(h(o));
e=new Error('a');e.toString=()=>'TS';console.log(h(e));
let n=0;e=new Error('a');Object.defineProperty(e,'message',{get(){n++;return 'got'}});console.log(h(e),n);
Error.prepareStackTrace=(e,s)=>e.name+'|'+e.message;e=new Error('a');e.name='P';console.log(h(e));Error.prepareStackTrace=undefined;
class D extends Error{constructor(m){super(m);this.message='changed'}};console.log(h(new D('m')));
e=new Error('a');const d=Object.getOwnPropertyDescriptor(e,'stack');console.log(typeof d.get,typeof d.value,d.enumerable);
}
{const e=new Error('a');const d=Object.getOwnPropertyDescriptor(e,'stack');console.log(d,d.get===Object.getOwnPropertyDescriptor(new TypeError('b'),'stack').get,Reflect.ownKeys(e));console.log(d.get.call({}),d.get.call(1),d.get.call(Object.create(e)).split('\n')[0]);const o={};Error.captureStackTrace(o);console.log(Reflect.ownKeys(o),JSON.stringify(o),o);e.stack=5;console.log(e.stack);e.stack='x';const c=Object.create(e);c.stack=9;console.log(Object.getOwnPropertyDescriptor(c,'stack'),e.stack);const u=require('util');console.log(u.inspect(new Error('q'),{showHidden:true}).split('\n').filter(l=>!/ at /.test(l)));const f=Object.freeze(new Error('z'));console.log(f.stack.length>9,f.stack===f.stack);const t={};d.set.call(t,1);console.log(t,Object.getOwnPropertyDescriptor(t,'stack'));
const s=structuredClone(new RangeError('k',{cause:1}));console.log(s.stack.split('\n')[0],s.cause,Object.keys(s));console.log({...new Error('z')},Object.assign({},new Error('p')));for(const k in new Error('i'))console.log(k);
console.log(Object.getOwnPropertyNames(o));class Q{constructor(){Error.captureStackTrace(this,Q)}};console.log(new Q().stack.split('\n').length>2,new Q());
Error.stackTraceLimit=0;console.log(new Error('none').stack);Error.stackTraceLimit=1;console.log(new Error('one').stack.split('\n').length);
}
{const u=require('util');const f=(e)=>console.log(u.inspect(e).split('\n').filter(l=>!/^ +at /.test(l)).join('|'));
f(Object.assign(new Error('t'),{name:'Zed'}));f(Object.assign(new TypeError('t'),{name:'Zed',code:'X'}));class A extends Error{};f(new A('m'));class B extends Error{constructor(m){super(m);this.name='B'}};f(new B('m'));class C extends TypeError{get name(){return 'Cee'}};f(new C('m'));
const e=new Error('a');e.message='b';f(e);const g=new Error('g');g.name='TypeError';f(g);const h=new Error('');h.name='Q';f(h);f(Object.assign(new RangeError('x\ny'),{name:'RangeError'}));const i=new Error('i');Object.defineProperty(i,'name',{value:'Hid',enumerable:false});f(i);const j=new Error('Zed');j.name='Zed';f(j);const k=new Error('n');k.name=5;f(k);
}
Error.stackTraceLimit = 3;
{const show = (n) => console.log(n + new Error('').stack.split('\n').slice(1, 3).filter((l) => /stacks\.js/.test(l)).map((l) => l.replace(/^ +at (?:async )?(?:.*\()?.*(stacks\.js:\d+:\d+)\)?$/, '$1')).join('|'));
function a() { show.call(null, 'call'); }  a();
function b() { show.apply(null, ['apply']); } b();
function c() { Reflect.apply(show, null, ['reflect']); } c();
function d(...x) { show(...x); } d('spread');
async function e() { await 1; show('async'); } e();
async function f() { await show('await'); } f();
class G { constructor() { show('new'); } static s() { show('static'); } get g() { show('get'); } m() { show('method'); } } new G().g; G.s(); new G().m();
[1].map(() => show('map')); [2, 1].sort(() => { show('sort'); return 0; }); 'a'.replace(/a/, () => { show('replace'); return ''; });
const o = { k() { show('objmethod'); }, l: () => show('arrow'), get z() { return show('getter'); }, toString() { show('tostr'); return ''; } }; o.k(); o.l(); o.z; `${o}`;
function* h() { show('gen'); yield; } h().next(); for (const x of h()) ;
async function i() { while (i.l?.length) { const d = i.l.shift(); await d.run(); } } i.l = [{ async run() { show('startlike'); } }]; i();
new Promise(() => show('promise')); Promise.resolve().then(() => show('then')); (() => show('iife'))(); (function () { show('fnexpr'); })();
JSON.stringify({ toJSON() { show('json'); } }); const [q = show('default')] = []; o?.k?.(); const t = show.bind(null, 'bound'); (function u() { t(); })();
 
}
