"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.F = exports.D = exports.C = void 0;
exports.A = A;
exports.B = B;
exports.E = E;
const jsx_runtime_1 = require("preact/jsx-runtime");
function A({ set, a = true }) {
    return (0, jsx_runtime_1.jsx)("i", { children: a ? (0, jsx_runtime_1.jsx)("b", { children: "(none)" }) : (0, jsx_runtime_1.jsx)("b", { children: "(it's) here" }) });
}
function B({ f }) {
    return f;
}
const C = ({ f }) => (0, jsx_runtime_1.jsx)("p", { children: f(1) });
exports.C = C;
const D = (on = () => (0, jsx_runtime_1.jsx)("b", { children: "(x)" }), g = (x) => x, h = (x) => x) => on;
exports.D = D;
function E(x) {
    return [(0, jsx_runtime_1.jsx)("b", { extends: "1", children: "(a)" }), (0, jsx_runtime_1.jsx)("b", { extends: true, children: "(a)" }), x];
}
class F {
    constructor() {
        this.n = () => { };
    }
    m({ f }) { return f; }
}
exports.F = F;
