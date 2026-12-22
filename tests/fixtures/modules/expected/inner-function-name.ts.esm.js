var Browser = function () {
    function Browser() { }
    class Other {
    }
    return Browser;
}();
function outer() { function Other() { } return Other; }
const Other = outer();
export { Browser as default, outer, Other };
