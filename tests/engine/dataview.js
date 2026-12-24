const t=(n,f)=>{try{const r=f();console.log(n,r)}catch(e){console.log(n,'|',e.name,'|',e.message)}};
const b=new ArrayBuffer(24),d=new DataView(b,4,16);const K=['Uint8','Int8','Uint16','Int16','Uint32','Int32','Float32','Float64'];
for(const k of K)for(const l of [true,false,undefined])for(const v of [1,-1,300,1.5,-129.7,NaN,2**31,-0,1e300,'7',undefined]){d['set'+k](3,v,l);console.log(k,l,v,Buffer.from(b).toString('hex'),d['get'+k](3,l),d['get'+k](2,!l))}
for(const k of ['BigInt64','BigUint64'])for(const l of [true,false])for(const v of [1n,-1n,2n**63n,2n**64n+5n]){d['set'+k](8,v,l);console.log(k,l,v,Buffer.from(b).toString('hex'),d['get'+k](8,l),d['get'+k](7))}
for(const a of [-1,16,15,Infinity,NaN,'1',1.9,undefined,2**40,null])for(const k of ['Uint8','Uint16','Float64'])t(k+a,()=>[d['get'+k](a),d['set'+k](a,1)]);
t('bi',()=>d.setBigInt64(0,1));t('n',()=>d.setInt8(0,1n));t('r',()=>DataView.prototype.getInt8.call({},0));t('r2',()=>DataView.prototype.setInt8.call(new Uint8Array(2),0));t('len',()=>[d.getInt8.length,d.setInt8.length,d.setFloat64.name]);t('sab',()=>{const v=new DataView(new SharedArrayBuffer(8));v.setInt32(0,-5);return v.getInt32(0)});
t('o',()=>new DataView(b,25));t('o',()=>new DataView(b,-1));t('o',()=>new DataView(b,20,5));t('o',()=>new DataView({}));t('o',()=>new DataView(b,'4').byteLength);t('o',()=>DataView(b));
t('gone',()=>{structuredClone(b,{transfer:[b]});return d.getInt8(0)});t('gone',()=>d.setInt8(0,1));t('gone',()=>d.byteLength);t('gone',()=>d.byteOffset);t('gone',()=>new DataView(b));
