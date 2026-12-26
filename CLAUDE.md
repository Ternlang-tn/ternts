# Working on ternts

ternts is TypeScript tooling written in [Tern](https://github.com/Ternlang-tn/tern) (compiled, looks like Python, isn't):
run `tern guide short` before writing any, `tern guide <topic>` for a part of it, and `tern check main.tn` often. Tern
must be built from its `dev` branch; releases are too old for this one. If `tern` is missing, run `harness/cloud-setup.sh`.
For wasm builds on Linux: `export WASI_SDK_PATH=/opt/wasi-sdk`.

## Rules

- Work goes to `dev` (from a cloud session: its own branch, brought up to date with `dev`). Commit and push as you go.
- **No GitHub Actions**: don't push to `main`, tag, or open pull requests (all of these start runs) until told to.
- No releases, version bumps or npm publishing until told to.
- No attribution lines (Co-Authored-By and the like) in commits.
- No settings or environment variables to switch features: decide in code. Nothing hard-coded for one package: fix the
  engine or the missing feature.
- Decide and act without asking; short, plain reports. Say what was measured and what wasn't.
- Low memory and speed are the point: measure both.

## Tests

`node tests/run.mjs [suite...]`: swc, fixtures, wasm, project, cli, nest, watch, keep, plugins, install, run
(tests/README.md). First `cd harness && npm ci`. The wasm files aren't in git: `node tests/run.mjs wasm --build-wasm`.

## Now: ternts as a full replacement for SWC

One product: ternts itself, no package of its own for SWC's name. `js/swc.cjs` has the API of `@swc/core`.

The minifier is `min/`: parse.tn (a tree), names.tn (scopes, short names), squeeze.tn (rewriting), inline.tn
(small functions written where they're called), spread.tn (functions called once, by a statement: written out there, so no
function is left), settle.tn (`var`s that nothing can see before they have their one value), recount.tn (uses, counted again between rounds), print.tn, map.tn (source maps), defs.tn (names replaced by values), min.tn (`Ask`: the options). `wasm.tn` exports it, `js/wasm.cjs` has
`minify()` and `transpiler({ minify })`.

Checked: 5,995 package files parse after it; Test262's language tests give the same results but for functions' names and
reading a `let` before its declaration; react-hook-form's 2,388 tests pass with all 10,625 files of its dependencies
minified (names kept); a minified TypeScript compiles the same. Over 1,077 package files it takes 1.3 s of CPU to SWC's
3.8, and the output is as small but for +0.54%, after gzip +0.16%, brotli +0.20%; smaller on 487 files, larger on 497. Two thirds of
the gzip difference is one file (vitest's index chunk: a library in it twice, 40 kB apart here and 30 there, and gzip looks back 32);
without it +0.06%. So size is done: a new rule has to be worth its risk. On single files it goes either
way: typescript.js 959 kB to 974 after gzip, react-dom 52.7 to 52.5. Judge a rule
by all the files together, never by those two.

Tools in `harness/min/` (copy `mincheck.tn` to the root and `tern build mincheck.tn -o harness/min/mc`; remove the copy):
`many.cjs` (does everything still parse), `t262.cjs`, `maps.cjs`, `cmp.cjs` (size and time against SWC, esbuild, terser),
`inplace.cjs` (minify a project's node_modules, then run its tests). Flags: w whole file, r rename, s rewrite, k keep
names, d NODE_ENV=production, m map, a ASCII.

It is reached through `js/swc.cjs` (`minify`, `minifySync`, `minify: true`, `jsc.minify`, `optimizer.globals`) and
`ternts build --minify` (class names are kept where decorators need them). What isn't done (`mangle.props`, name caches)
throws an error that says so. The `minify` suite runs each case before and after minifying: add one for every new rule.

A rule that changes what a global means (`Infinity`, `undefined`, `Error`) must not apply inside `with` (`m.withs`).

Next, in this order:

1. Windows: run what's new in events/ there (hot updates), and have it name what was saved (`told`), as on macOS and Linux.
2. `parse`/`print`, SystemJS. SWC's compiled plugins can't run: say so.

About size: our names compress as well as SWC's (tried by swapping them). Not all of SWC's lead is right: a 'use strict' after other
statements means nothing, but SWC moves it to the front and the function turns strict (axe-core has one). Tried without gain:
constants on the left of `===`. A function used once is only moved to where it's used if that doesn't make it more often (not into a
loop or another function), which SWC does.

AMD and UMD (`module.type`) are the CommonJS output in a wrapper: ts/wrap.tn, as is `module.lazy` (with it SWC's `export * as x`
gives out a function instead of the module; ours loads that one at once). ts/cjs.tn renames a module's own `exports`, `require`
and names like our helpers'. Compared with SWC by loading 2,751 files of real packages both ways: what differs is code SWC gets wrong
(a `globals` option it ignores, `global.7Hgffdpc`, `export =` on a page), or the test's doing. Loading packages runs them: sandboxed only.

Hot updates in `ternts serve`: `node harness/hot.mjs BIN NODE_MODULES [package.json beside playwright-core]` tries 10 ways to
write a component in Chrome. Unnamed ones keep their state too: ts/scan.tn marks them `bare`.

React refresh (`transform.react.refresh`, with `development` as in SWC) is `ts/refresh.tn`. Compared with SWC in real React
over 22 edits, as ES modules and CommonJS: the same, but unnamed default exports update here and stay old with SWC.

`node harness/cuts.mjs tests/fixtures --most 10` compiles half-typed code (files cut off anywhere): run it after changes to
the parser. A crash there used to end `ternts serve`; now only the saved file gets an error (`read_saved` in serve.tn).

A save in `ternts serve` is on screen in about 7 ms (Excalidraw, macOS): events/events_macos.tn hears of known files through
kqueue, as FSEvents takes 11 ms. On Linux it's inotify with `poll` (run in a container on arm64, without a browser): 3 ms until a save is taken
with 10,000 modules, 11 when saved by renaming. A directory removed and made again (git) needs a new watch (`lost`), and a
directory's time moves on only every few ms there, so watcher.tn lists those that were named whatever their time says.
The events name what was saved (`told`), and only that is looked at; the rest 30 ms later (`owed`), in case a name is missing. So a
save costs the same in a big app: 3-4 ms until the page is told with 10,000 modules (it was 16-29). An idle server looks at
everything every 5 s once events have proven to come (else every second), on one core: 0.5% of a core with 10,000 modules,
0.15% for Excalidraw. All cores at once cost four times the CPU time: only for when someone waits. Windows doesn't give
names yet: there every look is at all files, on all cores.
`ternts watch` hears of saves the same way: 4 ms from a save to the JavaScript on disk (it was 14).

Several suites at once: build first (`tern build main.tn -o /tmp/ternts`), then `TERNTS_BIN=/tmp/ternts node tests/run.mjs X &`
for each; otherwise every run builds its own.
