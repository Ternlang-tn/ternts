import { sign, sin } from "./math";
export function longitude(p) { return sign(p); }
export default function (n) {
    for (var j = 0; j < n; ++j) {
        var delta = j - 1, sign = delta >= 0 ? 1 : -1;
        sin(sign * delta);
    }
    return sign;
}
