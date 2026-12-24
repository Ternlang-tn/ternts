const t=(f)=>{try{console.log(f())}catch(e){console.log(e.name,e.message)}};
t(()=>{const e=new AggregateError([1,new Error('q')],'x',{cause:3});return [e.name,Object.getOwnPropertyNames(e),e.cause,e.errors.length,Object.keys(e),e.stack.split('\n')[0],String(e)]});
t(()=>AggregateError([1]).errors); t(()=>{const e=AggregateError([1]);return Object.getOwnPropertyNames(e)}); t(()=>AggregateError.length); 
t(()=>[Object.getOwnPropertyNames(AggregateError.prototype).sort(),AggregateError.name,Object.getOwnPropertyDescriptor(AggregateError.prototype,'name'),Object.getOwnPropertyDescriptor(AggregateError,'prototype').writable]);
class B extends AggregateError{}; t(()=>[new B([2],'k') instanceof B,new B([2]).errors,new B([]).name]);
Promise.any([Promise.reject(1)]).catch(e=>console.log(e.name,e.message,e.errors,e.stack.split('\n')[0]));
