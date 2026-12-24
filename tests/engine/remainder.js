const show = (v) => (Object.is(v, -0) ? "-0" : String(v));
const xs = [0, -0, 1, -1, 4, -4.5, 5.5, 1e300, -1e300, 1.7976931348623157e308, 9007199254740991, -9007199254740991, 5e-324, 0.1, -0.3, 123456.789];
for (const x of xs) console.log(xs.concat(65535, 2, 1.5, Infinity, NaN).map((y) => show(x % y)).join());
