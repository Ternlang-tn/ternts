"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const m_1 = require("m");
const a = (0, m_1.f)({});
(0, m_1.f)(a);
const b = (0, m_1.f)({});
(0, m_1.g)(b);
let c = a;
(0, m_1.f)(c);
const d = b;
function over(x) { }
(0, m_1.g)(d);
const e = d;
function inner() {
    const z = a;
    (0, m_1.f)(z);
}
(0, m_1.g)(inner);
(0, m_1.f)(1);
