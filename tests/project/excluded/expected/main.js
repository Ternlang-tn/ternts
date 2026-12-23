"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.x = exports.later = exports.b = void 0;
const chart_spec_1 = require("./chart-spec");
var b_spec_1 = require("@lib/b-spec");
Object.defineProperty(exports, "b", { enumerable: true, get: function () { return b_spec_1.b; } });
__exportStar(require("./star-spec"), exports);
require("./side-spec");
const kit_skip_1 = require("./kit.skip");
const later = () => Promise.resolve().then(() => require('./lazy-spec'));
exports.later = later;
exports.x = chart_spec_1.chart + kit_skip_1.kit;
