// Babel's class output: the exported name is the variable, not the function inside it.
var Browser = function () {
  function Browser() {}
  class Other {}
  return Browser;
}();
function outer() { function Other() {} return Other; }
const Other = outer();
export { Browser as default, outer, Other };
