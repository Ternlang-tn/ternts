// The browser side of `ternts serve`: module functions registered by the server's bundles run
// on first require; changed modules are replaced over a WebSocket (React Fast Refresh).
// The server puts react-refresh's runtime (self.__RT) and self.__ternts = { env, worker } first.
(() => {
  'use strict';
  const { env, worker } = self.__ternts;
  const RT = self.__RT;
  const defs = new Map();        // id -> { deps, fn, nodeEsm, name }
  const mods = new Map();        // id -> { id, exports, parents, hot, done, stars }
  const byExports = new WeakMap();
  const stars = new WeakMap();
  const has = Object.prototype.hasOwnProperty;

  const bare = new WeakSet();    // components without a name (export default () => <p/>), which React's own test takes for something else
  const likely = (x) => RT.isLikelyComponentType(x) || bare.has(x);

  if (RT && !worker) RT.injectIntoGlobalHook(self);
  if (!self.global) self.global = self;

  // ---- TypeScript's module helpers
  function bind(to, from, k, as = k) {
    Object.defineProperty(to, as, { enumerable: true, configurable: true, get: () => from[k] });
  }
  function star(mod, node) {
    if (mod && mod.__esModule && !node) return mod;
    const obj = mod !== null && (typeof mod === 'object' || typeof mod === 'function');
    const seen = obj && !node && stars.get(mod);
    if (seen) return seen;
    const r = {};
    if (obj) for (const k of Object.getOwnPropertyNames(mod)) if (k !== 'default' && !(typeof mod === 'function' && (k === 'arguments' || k === 'caller'))) bind(r, mod, k);
    r.default = mod;
    if (obj && !node) stars.set(mod, r);
    return r;
  }
  function exportStar(from, to) {
    const copy = () => { for (const k in from) if (k !== 'default' && !has.call(to, k)) bind(to, from, k); };
    copy();
    const m = from && typeof from === 'object' && byExports.get(from);
    if (m && !m.done) m.stars.push(copy);          // a cycle: its later exports too
  }
  self.__decorate = function (ds, target, key, desc) {
    const c = arguments.length;
    let r = c < 3 ? target : desc === null ? Object.getOwnPropertyDescriptor(target, key) : desc;
    for (let i = ds.length - 1; i >= 0; i--) if (ds[i]) r = (c < 3 ? ds[i](r) : desc === undefined ? ds[i](target, key) : ds[i](target, key, r)) || r;
    if (c > 2 && r) Object.defineProperty(target, key, r);
    return r;
  };
  self.__param = (i, d) => (t, k) => d(t, k, i);
  self.__metadata = (k, v) => (typeof Reflect === 'object' && typeof Reflect.metadata === 'function' ? Reflect.metadata(k, v) : undefined);

  // An empty module: whatever is imported from it is a function that does nothing.
  const nothing = new Proxy({ __esModule: true }, { get: (t, k) => (k === '__esModule' ? true : typeof k === 'symbol' || k === 'then' ? undefined : noop) });
  const noop = () => noop;
  // vite-plugin-pwa's modules: there's no service worker in development.
  const pwa = { __esModule: true, registerSW: noop, useRegisterSW: () => ({ needRefresh: [false, noop], offlineReady: [false, noop], updateServiceWorker: async () => {} }) };
  const virtual = (spec) => (spec.startsWith('virtual:pwa-register') ? pwa : nothing);

  // ---- modules
  let waits = false;             // some module has a top-level await
  self.__def = (id, name, deps, fn, nodeEsm) => { waits ||= nodeEsm > 2; defs.set(id, { name, deps, fn, nodeEsm: nodeEsm & 3, waits: nodeEsm > 2 }); };

  // What a module imports as it starts, in order.
  function* needs(d) {
    for (const k in d.deps) {
      const to = d.deps[k];
      if (/^(import|url) /.test(k)) continue;
      if (typeof to === 'number' && to >= 0) yield to;
      else if (typeof to === 'object') for (const n in to) yield to[n][0];
    }
  }
  function mustWait(id, seen = new Set()) {      // does it or anything it imports have a top-level await?
    if (!waits || mods.get(id)?.done || seen.has(id)) return false;
    seen.add(id);
    const d = defs.get(id);
    if (!d) return false;
    if (d.waits) return true;
    for (const to of needs(d)) if (mustWait(to, seen)) return true;
    return false;
  }
  // load(), for those: what they import first, each one waited for.
  const waiting = new Map();
  async function loadWaiting(id, parent, path = new Set()) {
    if (mods.get(id)?.done || path.has(id)) return;
    if (waiting.has(id)) return waiting.get(id);
    const run = async () => {
      const d = defs.get(id), below = new Set(path).add(id);
      if (d && !mods.has(id)) begin(id, parent).pending = true;   // (what it imports may import it: that's a cycle, not a reason to run it)
      if (d) for (const to of needs(d)) if (!below.has(to)) { if (mustWait(to)) await loadWaiting(to, id, below); else load(to, id); }
      if (mods.get(id)?.pending) mods.get(id).pending = false, go(id); else load(id, parent);
      await mods.get(id).running;
    };
    const p = run().catch((e) => { if (mods.get(id)?.pending) mods.delete(id); throw e; }).finally(() => waiting.delete(id));
    waiting.set(id, p);
    return p;
  }
  function load(id, parent) {
    let m = mods.get(id);
    if (m) { if (parent !== undefined) m.parents.add(parent); return m.exports; }
    if (!defs.has(id)) throw new Error(`module ${id} isn't loaded`);
    begin(id, parent);
    return go(id);
  }
  function begin(id, parent) {
    const m = { id, exports: {}, parents: new Set(parent === undefined ? [] : [parent]), hot: null, done: false, stars: [] };
    mods.set(id, m);
    byExports.set(m.exports, m);
    return m;
  }
  function go(id) {
    const m = mods.get(id), d = defs.get(id);
    const need = (spec) => {
      const to = d.deps[spec];
      if (typeof to === 'string') return to;       // an asset: its URL
      if (to === -2) return virtual(spec);
      if (to === -1 && /\.(css|scss)(\?|$)/.test(d.name)) { console.warn(`Can't find the stylesheet "${spec}", imported by ${d.name}`); return {}; }
      if (to === undefined || to === -1) throw new Error(`Can't find "${spec}", imported by ${d.name}`);
      if (typeof to === 'object') return pick(to, id);
      return load(to, id);
    };
    const imp = (spec) => {
      const to = d.deps['import ' + spec];
      if (typeof to === 'string') return Promise.resolve({ default: to });
      if (to === -2) return Promise.resolve(virtual(spec));
      if (to === undefined) return import(/* @vite-ignore */ spec);
      if (to === -1) return Promise.reject(new Error(`Can't find "${spec}", imported by ${d.name}`));
      return (defs.has(to) ? Promise.resolve() : chunk(to)).then(() => mustWait(to) ? loadWaiting(to, id) : 0).then(() => star(load(to, id), needsNode(d, to)));
    };
    const node = (x) => d.nodeEsm === 2 && x && x.__esModule && byExports.get(x) && !isEsm(byExports.get(x).id);
    const meta = { env, url: new URL('/' + d.name, self.location.href).href, hot: hot(m) };
    const refresh = (n, type, key, hooks) => {
      if (!RT || !type || (typeof type !== 'function' && typeof type !== 'object')) return;
      if (n === '*') bare.add(type);
      if (/^[A-Z]/.test(n) && likely(type)) RT.register(type, `${id} ${n}`);
      if (key && (typeof type === 'function' || type.$$typeof)) RT.setSignature(type, key, false, hooks);
    };
    const end = () => {
      m.done = true;
      if (m.exports !== null && (typeof m.exports === 'object' || typeof m.exports === 'function')) byExports.set(m.exports, m);
      for (const f of m.stars) f();
      if (RT && !worker && !/node_modules/.test(d.name)) registerExports(m);
    };
    try {
      const r = d.fn.call(m.exports, m, m.exports, need, imp, meta, (spec) => d.deps['url ' + spec], refresh,
        (x) => (x && x.__esModule && !node(x) ? x : { default: x }), (x) => star(x, node(x)), exportStar);
      if (d.waits) { m.running = r.then(end, (e) => { mods.delete(id); throw e; }); return m.exports; }
    } catch (e) {
      mods.delete(id);
      throw e;
    }
    end();
    return m.exports;
  }
  // Names imported from a package's index, each from the module that defines it.
  function pick(names, id) {
    const x = Object.defineProperty({}, '__esModule', { value: true });
    for (const k in names) {
      const [to, name] = names[k];
      load(to, id);
      const m = mods.get(to);
      Object.defineProperty(x, k, { enumerable: true, get: () => m.exports[name] });
    }
    return x;
  }
  const isEsm = (id) => defs.get(id).nodeEsm !== 0;  // (0: CommonJS source, 1: ES module, 2: Node's rules)
  const needsNode = (d, to) => d.nodeEsm === 2 && defs.get(to) && !isEsm(to);
  self.__start = (ids) => {
    try {
      let after;                 // (once one waits, the ones after it do)
      for (const id of ids) {
        if (!after && !mustWait(id)) load(id);
        else after = (after || Promise.resolve()).then(() => loadWaiting(id)).then(() => load(id));
      }
      after?.catch((e) => { overlay(e); throw e; });
    } catch (e) { overlay(e); throw e; }
  };

  const chunks = new Map();
  function chunk(id) {
    if (!chunks.has(id)) chunks.set(id, script(`/@c/${id}`).catch((e) => { chunks.delete(id); throw e; }));
    return chunks.get(id);
  }
  function script(src) {
    if (worker) return fetch(src).then((r) => r.text()).then((t) => { (0, eval)(t + `\n//# sourceURL=${src}`); });
    return new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => { s.remove(); ok(); };
      s.onerror = () => fail(new Error(`can't load ${src}`));
      document.head.append(s);
    });
  }

  // ---- CSS
  self.__css = (name, text) => {
    if (worker) return;
    let el = document.querySelector(`style[data-ternts=${JSON.stringify(name)}]`);
    if (!el) {
      el = document.createElement('style');
      el.dataset.ternts = name;
      document.head.append(el);
    }
    el.textContent = text;
  };

  // ---- hot updates
  const kept = new Map(), heard = new Map();     // import.meta.hot.data, by module; .on's callbacks, by event
  function hot(m) {
    if (!kept.has(m.id)) kept.set(m.id, {});
    const h = (m.hot = { self: false, on: [], dispose: [], heard: [], data: kept.get(m.id) });
    return {
      get data() { return h.data; },
      accept(a, b) {
        if (a === undefined || typeof a === 'function') { h.self = true; if (a) h.on.push(a); }
        else if (b) h.self = false;
      },
      acceptExports(names, f) { h.self = true; if (f) h.on.push(f); },
      dispose(f) { h.dispose.push(f); },
      on(ev, f) { if (!heard.has(ev)) heard.set(ev, new Set()); heard.get(ev).add(f); h.heard.push([ev, f]); },
      off(ev, f) { heard.get(ev)?.delete(f); },
      prune() {}, send() {}, decline() {},
      invalidate() { self.location.reload(); },
    };
  }
  function exportsOf(m) {
    const x = m.exports, r = [];
    if (!x || typeof x !== 'object') return r;
    for (const k of Object.keys(x)) if (k !== '__esModule') r.push([k, x[k]]);
    return r;
  }
  function registerExports(m) {
    let list;
    try { list = exportsOf(m); } catch { return; }
    for (const [k, v] of list) if (v && likely(v)) RT.register(v, `${m.id} export ${k}`);
  }
  const isBoundary = (m) => {
    const list = RT ? exportsOf(m) : [];
    return list.length > 0 && list.every(([, v]) => likely(v));
  };
  const accepts = (m) => m.hot.self || /\.(css|scss|sass)$/.test(defs.get(m.id).name) && !/\.module\./.test(defs.get(m.id).name) || isBoundary(m);

  function apply(ids) {
    const out = new Set(), redo = [];
    const todo = ids.filter((id) => mods.has(id));
    while (todo.length) {
      const id = todo.shift();
      if (out.has(id)) continue;
      out.add(id);
      const m = mods.get(id);
      if (accepts(m)) { redo.push(m); continue; }
      const parents = [...m.parents].filter((p) => mods.has(p));
      if (!parents.length) return self.location.reload();
      todo.push(...parents);
    }
    for (const id of out) if (defs.get(id).waits) return self.location.reload();
    const old = new Map();
    for (const id of out) {
      const m = mods.get(id);
      for (const f of m.hot.dispose) f(m.hot.data);
      for (const [ev, f] of m.hot.heard) heard.get(ev).delete(f);
      old.set(id, m);
      mods.delete(id);
    }
    for (const m of redo) {
      const wasBoundary = !m.hot.self && isBoundary(m);
      load(m.id);
      const now = mods.get(m.id);
      for (const p of m.parents) now.parents.add(p);
      for (const f of m.hot.on) f(now.exports);
      if (wasBoundary && !isBoundary(now)) return self.location.reload();
    }
    for (const [id, m] of old) if (mods.has(id)) for (const p of m.parents) mods.get(id).parents.add(p);
    if (RT) RT.performReactRefresh();
  }

  function overlay(e) {
    if (worker) return;
    document.getElementById('ternts-error')?.remove();
    if (!e) return;
    const el = document.createElement('pre');
    el.id = 'ternts-error';
    el.style.cssText = 'position:fixed;inset:0;margin:0;padding:32px;z-index:2147483647;background:#181818f2;color:#ff8080;font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow:auto';
    el.textContent = e.stack && String(e.stack).includes(e.message) ? e.stack : String(e.message || e);
    el.onclick = () => el.remove();
    (document.body || document.documentElement).append(el);
  }

  if (worker) return;
  self.addEventListener('error', (ev) => { if (ev.error instanceof SyntaxError) overlay(ev.error); });
  let queue = Promise.resolve();
  function connect(again) {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/@ws${self.__ternts.css ? '?css=' + self.__ternts.css : ''}`);
    ws.onopen = () => { if (again) location.reload(); };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'reload') location.reload();
      else if (msg.type === 'error') overlay(new Error(msg.message));
      else if (msg.type === 'custom') queue = queue.then(() => { for (const { event, data } of msg.list) for (const f of heard.get(event) || []) f(data); }).catch(overlay);
      else if (msg.type === 'update') {
        queue = queue.then(() => script(`/@u/${msg.ids.join(',')}?v=${msg.version}`)).then(() => { overlay(null); apply(msg.changed); }).catch(overlay);
      }
    };
    ws.onclose = () => setTimeout(() => connect(true), 500);
  }
  document.addEventListener('DOMContentLoaded', () => connect(false));   // (after the page's scripts: they say which CSS they have)
})();
