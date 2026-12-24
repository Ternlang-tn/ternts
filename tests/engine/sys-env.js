const { execFileSync } = require('child_process'); const out = [];
process.env.ENV_A = 5; process.env.ENV_B = undefined; out.push(process.env.ENV_A, typeof process.env.ENV_A, process.env.ENV_B, process.env.ENV_NONE, 'ENV_NONE' in process.env, 'ENV_A' in process.env);
out.push(Object.keys(process.env).includes('PATH'), Object.keys(process.env).includes('ENV_A'), { ...process.env }.ENV_A, Object.entries(process.env).filter(([k]) => /^ENV_/.test(k)).join(), process.env.hasOwnProperty('PATH'), JSON.stringify(process.env).includes('"ENV_A":"5"'));
const child = () => execFileSync(process.execPath, ['-p', 'String(process.env.ENV_A) + "|" + String(process.env.HOME)']).toString().trim().split('|');
out.push(child()[0]); out.push(delete process.env.ENV_A, process.env.ENV_A, child()[0], delete process.env.HOME, process.env.HOME, child()[1]);
try { process.env[Symbol('x')] = 1; } catch (e) { out.push(e.name, e.message); } try { process.env.X = Symbol('y'); } catch (e) { out.push(e.name); }
try { Object.defineProperty(process.env, 'ENV_C', { value: 1 }); } catch (e) { out.push(e.code, e.message); } out.push(Object.prototype.toString.call(process.env), Object.assign({}, process.env).ENV_B);
console.log(out.join('\n'));
