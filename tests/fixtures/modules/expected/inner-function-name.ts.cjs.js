"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Other = exports.default = void 0;
exports.outer = outer;
var Browser = function () {
    function Browser() { }
    class Other {
    }
    return Browser;
}();
exports.default = Browser;
function outer() { function Other() { } return Other; }
const Other = outer();
exports.Other = Other;
