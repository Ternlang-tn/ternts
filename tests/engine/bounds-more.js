// Typed arrays' bounds, BigInts where numbers are wanted, Symbol.hasInstance, finished() of the web's streams.
const t=(n,f)=>{try{const r=f();console.log(n,r)}catch(e){console.log(n,'|',e.name,'|',e.message)}};
const b=new ArrayBuffer(8);
for(const a of [[b,0,100],[b,9],[b,-1],[b,8],[b,4,2],[b,4,-1],[b,1.7],[b,'2'],[b,NaN],[b,undefined,3],[b,0,2.5],[b,4,NaN],[b,0,Infinity],[b,0,2**40],[1.5],[-1],[NaN],['3'],[true],[b,8,0],[b,2**40]])for(const T of [Uint8Array,Uint32Array])t(T.name+a.slice(+(a[0]===b)).join(),()=>new T(...a).length);
t('odd',()=>new Uint16Array(new ArrayBuffer(3)));t('odd0',()=>new Uint16Array(new ArrayBuffer(3),0,1).length);t('odd2',()=>new Uint16Array(new ArrayBuffer(3),2));
t('ab',()=>new ArrayBuffer(-1));t('ab2',()=>new ArrayBuffer(2.5).byteLength);t('ab3',()=>new ArrayBuffer('4').byteLength);t('ab4',()=>new ArrayBuffer(NaN).byteLength);t('ab5',()=>new ArrayBuffer(2**53).byteLength);t('ab7',()=>new ArrayBuffer().byteLength);t('call',()=>ArrayBuffer(3));
const u=new Uint8Array(4);t('set-1',()=>u.set([1],-1));t('set5',()=>u.set([1],5));t('setu',()=>u.set(new Uint8Array(3),2));t('set1',()=>(u.set([1,2],2.9),u));t('setn',()=>(u.set([7],NaN),u));t('sub',()=>u.subarray(-9,99).length);t('sub2',()=>u.subarray(3,1).length);
const d=structuredClone(b,{transfer:[b]});t('gone',()=>[b.detached,b.byteLength]);t('goneT',()=>new Uint8Array(b));t('goneD',()=>new DataView(b));
{
for(const f of [()=>+1n,()=>Math.max(1n),()=>isNaN(1n),()=>new Uint8Array([1n]),()=>Math.floor(1n),()=>1n-1,()=>Number(1n),()=>new Uint8Array(3).fill(1n),()=>parseInt(5n),()=>"abc".charAt(1n),()=>[1,2].at(1n),()=>new Date(1n),()=>{const u=new Uint8Array(1);u[0]=1n},()=>1n>>>0n,()=>+{valueOf(){return 2n}},()=>Math.min({valueOf(){return 2n}})])try{console.log(f())}catch(e){console.log(e.message)}
}{
let a=1n;a++;console.log(a,-a,1n<2,2>1n,1n==1,"1"==1n,Number(5n),Number({valueOf(){return 7n}}),1n<"2",new Number(3n),[3n,1n,2].sort(),Number("0x10"),Number(new Date(5)));try{Number(Symbol())}catch(e){console.log(e.message)}
}{
const h=Function.prototype[Symbol.hasInstance];console.log(h,h.name,h.length,h.call(Array,[]),h.call(Map,[]),h.call(5,{}) );
class A{static [Symbol.hasInstance](x){return x===1}};console.log(1 instanceof A,new A() instanceof A,h.call(A,new A()));function F(){}const B=F.bind(null);console.log(new F() instanceof B,h.call(B,new F()));
try{1 instanceof {}}catch(e){console.log(e.message)}
let t=0;for(let i=0;i<1e6;i++)if([] instanceof Array)t++;console.log(t);
try{({}) instanceof (()=>{})}catch(e){console.log(e.message)}
}
