// process.kill, right and wrong, and signals with listeners.
const t=(f)=>{try{return f()}catch(e){return [e.name,e.code,e.message,e.errno,e.syscall].join()}};
process.on('SIGUSR2',(s,n)=>console.log(s,n)); process.once('SIGHUP',(s)=>console.log(s)); process.kill(process.pid,'SIGUSR2'); process.kill(process.pid,'SIGHUP');
console.log(t(()=>process.kill(999999)),t(()=>process.kill('x')),t(()=>process.kill(1,'SIGX')),t(()=>process.kill(process.pid,0)),t(()=>process.kill(1,'toString')),t(()=>process.kill(process.pid,500)));
setTimeout(() => { process.removeAllListeners('SIGUSR2'); console.log(process.listenerCount('SIGUSR2')); }, 50);
