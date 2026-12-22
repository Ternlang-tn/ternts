import { f, g, type T } from "m"
const a = f({})
interface R { a: 1 }
f(a)
const b = f({})
type S = 1
g(b)
let c = a

declare module "x" {
  interface R { b: 2 }
}

f(c)
const d = b
declare const q: number
function over(x: string): void
function over(x: any) {}
g(d)
const e = d
export type { T }
function inner() {
  const z = a
  interface Q { a: 1 }
  type U = 2
  f(z)
}
g(inner);
interface V {}
f(1)
