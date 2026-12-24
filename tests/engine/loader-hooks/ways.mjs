import { helper } from './helper.mjs';
let tag = 'none', port;
export async function initialize(data) { tag = data.tag; port = data.port; port.postMessage('ready ' + tag + helper); }
export async function resolve(id, context, next) {
  if (id === 'virtual:a') return { url: 'virtual:a', shortCircuit: true };
  if (id === 'thrower') throw Object.assign(new TypeError('no thrower'), { code: 'E_NONE' });
  if (id === 'renamed') return next('./real.mjs', context);
  const r = await next(id, context); if (id === './real.mjs') port.postMessage('resolved ' + r.format + ' ' + context.conditions.join() + ' ' + context.parentURL.split('/').pop()); return r;
}
export async function load(url, context, next) {
  if (url === 'virtual:a') return { format: 'module', source: `export default ${JSON.stringify(tag)}; export const url = import.meta.url`, shortCircuit: true };
  const r = await next(url, context); if (url.endsWith('changed.mjs')) return { ...r, source: String(r.source).replace('before', 'after') }; if (url.endsWith('text.txt')) return r; return r;
}
