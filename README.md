# ternTS

TypeScript to JavaScript, exactly like `tsc`, but much faster. For any TypeScript project:
Node servers, React and JSX, libraries, decorators (NestJS, TypeORM, Angular) and all.

Written in [Tern](https://ternlang.dev). Try it in your browser: [ternlang.dev/ts](https://ternlang.dev/ts/)

```sh
npm i -D @ternlang/ternts@experimental
```

## Benchmarks

| | VS Code (13,454 files) | NestJS (1,959 files) |
|---|---|---|
| **ternTS** | **1.33 s** | **32 ms** |
| swc | 6.07 s | 202 ms |
| tsgo | 22.2 s | 624 ms |
| tsc | 40.2 s | 1.44 s |

## Usage

```sh
npx ternts build          # builds the project in tsconfig.json
npx ternts dev --warm     # build, run, and restart on save
```

- Jest: `transform: { '^.+\\.tsx?$': '@ternlang/ternts/jest' }`
- Vitest: `plugins: [ternts()]` from `@ternlang/ternts/vite`
- Node: `node --import @ternlang/ternts/register src/main.ts`

### Dev server (new, from source for now)

```sh
ternts serve              # React + TypeScript on http://localhost:5173
```

One binary, no Node process. It has Fast Refresh, CSS, CSS modules, SCSS, npm packages, workers,
`import()`, `import.meta.glob`, `.env` files and tsconfig `paths`.

It reads `vite.config.ts` without running it: `base`, `define`, `resolve.alias`, `server.proxy`,
`server.port`, `envDir`, `envPrefix`, `publicDir` and SCSS `additionalData`. These plugins are built
in: React, tsconfig paths, svgr, EJS (`if`/`else` and values) and the PWA plugin's modules. Other
Vite plugins don't run; it names each one it skips when it starts.

Tailwind CSS v4 is built in too: `@theme`, `@utility`, `@custom-variant`, `@apply`, `@source` and the
rest, with the same rules in the same order as Tailwind's own compiler over its whole class list
(`tests/tailwind.mjs`). Its JavaScript plugins and configs (`@plugin`, `@config`), `prefix()` and
Tailwind v3 aren't supported.

Still missing: source maps, top-level await, SCSS `@extend`, WebSockets through the proxy
and production builds.

Excalidraw's app, from starting the server to its canvas in a fresh Chrome tab, and the server's
memory 2 s later (macOS footprint, all processes; median of 3, M-series Mac in normal use):

| | first start | next start | memory |
|---|---|---|---|
| **ternts serve** | **0.51 s** | **0.44 s** | **50 MB** |
| oj 0.5.20 | 1.99 s | 0.79 s | 299-355 MB |
| Vite 5.0.12, type checker plugin off | 3.05 s | 2.30 s | 669-1,071 MB |

Excalidraw pins that Vite version. oj and Vite support Excalidraw's Vite plugins (PWA, SVG
components, HTML templates), which ternts leaves out, and its index.html had its template blocks
removed for all three. `bench/serve.mjs` runs the comparison.

## Status

Experimental. Tested on VS Code, Grafana, Excalidraw, NestJS, Immich and Twenty: practically every
file matches tsc's output, and NestJS's and Immich's own test suites pass with ternTS.

No type checking (keep `tsc --noEmit` for that). Please open an issue if anything differs from tsc.

## License

MIT or Apache-2.0
