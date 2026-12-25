'use strict';
// Text that is changed in places: put() around a node, cut() for a part of it, then ready() and render() what goes into
// `out`. Knows where each part came from, for the source map.
const { lines, vlq } = require('./print.cjs');

class Edits {
  constructor(src) {
    this.src = src;
    this.at = (n) => n - 1;                        // a span's place in src
    if (/[^\x00-\x7f]/.test(src)) {
      const places = new Uint32Array(Buffer.byteLength(src) + 1);
      let b = 0, i = 0;
      for (const c of src) { const n = c.codePointAt(0), size = n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4; places[b] = i; b += size; i += c.length; }
      places[b] = i;
      this.at = (n) => places[n - 1];
    }
    this.before = new Map(); this.after = new Map(); this.cuts = [];
  }
  start(n) { return this.at(n.span.start); }
  end(n) { return this.at(n.span.end); }
  put(n, open, close) {
    const a = this.start(n), b = this.end(n);
    this.before.set(a, (this.before.get(a) || '') + open);
    this.after.set(b, close + (this.after.get(b) || ''));
  }
  cut(a, b, text = '') { this.cuts.push([a, b, text]); }

  ready() {
    this.out = ''; this.slices = [];
    this.cuts.sort((a, b) => a[0] - b[0]);
    this.places = [...new Set([...this.before.keys(), ...this.after.keys()])].sort((a, b) => a - b);
  }
  render(a, b) {
    let i = a, c = this.cuts.findIndex((x) => x[0] >= a);
    if (c < 0) c = this.cuts.length;
    const upTo = (end) => { if (end > i) { this.slices.push([i, end, this.out.length]); this.out += this.src.slice(i, end); i = end; } };
    let low = 0, high = this.places.length;
    while (low < high) { const m = (low + high) >> 1; if (this.places[m] < a) low = m + 1; else high = m; }
    for (;;) {
      const p = low < this.places.length && this.places[low] <= b ? this.places[low] : Infinity, cut = c < this.cuts.length && this.cuts[c][0] < b ? this.cuts[c] : null;
      if (p === Infinity && !cut) break;
      if (cut && cut[0] < p) { upTo(cut[0]); this.out += cut[2]; i = Math.max(i, cut[1]); c++; continue; }
      upTo(p);
      if (p > a) this.out += this.after.get(p) || '';
      if (p < b) this.out += this.before.get(p) || '';
      low++;
    }
    upTo(b);
  }

  // The mappings of src (text), moved to where its parts are now.
  mappings(text) {
    const { src } = this;
    const starts = [0];
    for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
    const slices = this.slices.slice().sort((a, b) => a[0] - b[0]), found = [];
    let s = 0;
    lines(text).forEach((l, row) => { for (const [column, , a, b, name] of l) {
      const p = starts[row] + column;
      while (s < slices.length && slices[s][1] <= p) s++;
      if (s === slices.length) return;
      if (slices[s][0] <= p) found.push([slices[s][2] + p - slices[s][0], a, b, name]);
    } });
    found.sort((a, b) => a[0] - b[0]);
    let out = '', o = 0, start = 0, before = 0, line = 0, column = 0, named = 0, fresh = true;
    for (const [place, a, b, name] of found) {
      for (let i = this.out.indexOf('\n', o); i >= 0 && i < place; i = this.out.indexOf('\n', o)) { out += ';'; o = start = i + 1; before = 0; fresh = true; }
      out += `${fresh ? '' : ','}${vlq(place - start - before)}A${vlq(a - line)}${vlq(b - column)}${name === undefined ? '' : vlq(name - named)}`;
      fresh = false; before = place - start; line = a; column = b;
      if (name !== undefined) named = name;
    }
    return out;
  }
}

module.exports = { Edits };
