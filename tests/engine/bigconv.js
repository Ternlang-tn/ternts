// What becomes a BigInt, and how it is refused.
const t=(f)=>{try{return f()}catch(e){return e.name+': '+e.message}};
for (const v of [{},[],[5],'x','12',1,true,undefined,null,Symbol('q'),{valueOf(){return 3n}},{valueOf(){return '8'}},()=>1]) console.log(t(()=>new BigInt64Array([v]).join()), t(()=>BigInt.asIntN(8,v)), t(()=>BigInt(v)));
