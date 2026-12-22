// `var sign` in the loop body is the function's: it hides the import in all of it, and only there.
import { sign, sin } from "./math";
export function longitude(p: number) { return sign(p); }
export default function (n: number) {
  for (var j = 0; j < n; ++j) {
    var delta = j - 1,
      sign = delta >= 0 ? 1 : -1;
    sin(sign * delta);
  }
  return sign;
}
