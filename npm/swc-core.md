# ternts in place of @swc/core

Tools that load SWC (Jest, NestJS, unplugin-swc, swc-loader, ...) use [ternts](https://ternlang.dev/ts/) instead, with your
`.swcrc` as it is:

```json
"@swc/core": "npm:@ternlang/swc-core@^1.15.32"
```

The JavaScript is what `tsc` writes, not what SWC does. Not supported, and refused with an error: SWC plugins, minifying,
polyfills (`env.mode`), targets below ES2015, UMD, AMD and SystemJS modules, and the syntax tree (`parse`, `print`).
