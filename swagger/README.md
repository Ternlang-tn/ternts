`@nestjs/swagger`'s compiler plugin for `ternts build` and `ternts dev`: see the top of
`swagger.tn` for what it adds. `types.tn` reads and follows types, `classes.tn` reads classes and
works out unwritten return types.

`tests/swagger/expected-VERSION.json` is what the fixture in `tests/swagger/src` says when it's
compiled by TypeScript with the real plugin of that version (`introspectComments: true`), as
printed by `tests/swagger/dump.cjs DIR`. To add a rule, extend the fixture and record all three
again.

Known differences:
- The order of a union's members in `enum: [...]` is the source's; TypeScript's depends on which
  literal it met first in the whole program.
- A return type that isn't written is followed through methods, classes, generics, locals and
  literals. Where that ends (Prisma's generated client, most of rxjs), the response has no type.
