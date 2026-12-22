"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.longitude = longitude;
exports.default = default_1;
const math_1 = require("./math");
function longitude(p) { return (0, math_1.sign)(p); }
function default_1(n) {
    for (var j = 0; j < n; ++j) {
        var delta = j - 1, sign = delta >= 0 ? 1 : -1;
        (0, math_1.sin)(sign * delta);
    }
    return sign;
}
