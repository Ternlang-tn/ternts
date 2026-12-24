const t = new Date('2026-03-05T00:05:09.042Z');
const f = (o, z='UTC') => { const d = new Intl.DateTimeFormat('en-US', { timeZone: z, ...o }); console.log(JSON.stringify(o), z, JSON.stringify(d.format(t)), d.formatToParts(t).map(p=>p.type+':'+p.value).join('|')); };
f({hour12:false, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', era:'short'});
f({hourCycle:'h23', hour:'2-digit', minute:'2-digit'}); f({hour:'2-digit', hour12:true}); f({hour:'numeric'});
f({month:'long', day:'numeric', hour:'numeric'}); f({month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}); f({month:'long', year:'numeric'}); f({weekday:'long'});
f({dateStyle:'full', timeStyle:'long'}, 'America/New_York'); f({dateStyle:'medium', timeStyle:'short'}, 'Asia/Kolkata');
for (const z of ['America/New_York','America/Los_Angeles','Europe/London','Europe/Paris','Asia/Kolkata','Australia/Sydney','Asia/Tokyo','UTC','+05:30','America/Phoenix','Pacific/Honolulu','America/Sao_Paulo']) { for (const n of ['short','long','shortOffset','longOffset']) { if (n.endsWith('Offset') && /London|UTC/.test(z)) continue; /* GMT or GMT+0: Nodes of one version differ */ const d = new Intl.DateTimeFormat('en-US', { timeZone: z, hour:'numeric', timeZoneName: n }); process.stdout.write(d.format(t) + ' ; ' + d.format(new Date('2026-07-05T12:00:00Z'))+' ; '); } console.log(z); }
console.log(new Intl.DateTimeFormat('en-US', {timeZone:'america/new_york'}).resolvedOptions().timeZone, typeof new Intl.DateTimeFormat().resolvedOptions().timeZone);
try { new Intl.DateTimeFormat('en-US', {timeZone:'Mars/Base'}) } catch (e) { console.log(e.name, e.message) }
console.log(new Date(2026, 0, 1).toString(), '|', new Date(0).toUTCString());
console.log(t.toLocaleString('en-US', {timeZone:'Europe/London'}), t.toLocaleDateString('en-US', {timeZone:'Pacific/Auckland'}), t.toLocaleTimeString('en-US', {timeZone:'Asia/Kathmandu'}));
console.log(new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', hour:'numeric', year:'numeric'}).format(new Date('2040-07-05T12:00:00Z')), new Date('1969-07-20T20:00:00Z').toLocaleString('en-US',{timeZone:'America/New_York'}));
