"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.F = exports.D = exports.C = void 0;
exports.A = A;
exports.B = B;
exports.E = E;
function A({ set, a = true }) {
    return React.createElement("i", null, a ? React.createElement("b", null, "(none)") : React.createElement("b", null, "(it's) here"));
}
function B({ f }) {
    return f;
}
const C = ({ f }) => React.createElement("p", null, f(1));
exports.C = C;
const D = (on = () => React.createElement("b", null, "(x)"), g = (x) => x, h = (x) => x) => on;
exports.D = D;
function E(x) {
    return [React.createElement("b", { extends: "1" }, "(a)"), React.createElement("b", { extends: true }, "(a)"), x];
}
class F {
    constructor() {
        this.n = () => { };
    }
    m({ f }) { return f; }
}
exports.F = F;
