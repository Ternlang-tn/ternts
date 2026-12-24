// Which letters /i and /iu take for the same: characters, classes and backreferences, for letters of many scripts.
const LETTERS = [...'kKsSßẞſ\u212a\u212bÅåµμΜςσΣθϑΘϴΩω\u2126ΐ\u1fd3ᾳᾼıİiIǅǆǄÿŸñÑяЯёЁћЋӏӀაᲐꭰᎠⅷⅧⓐⒶﬅﬆ𐐀𐐨'];
for (const a of LETTERS) {
  let r = ''; for (const f of ['i', 'iu']) { const one = new RegExp('^' + a + '$', f), set = new RegExp('^[' + a + ']$', 'iu' === f ? f : a.length > 1 ? 'iu' : f), not = new RegExp('^[^' + a + ']$', 'iu' === f ? f : a.length > 1 ? 'iu' : f), back = new RegExp('^(' + a + ')\\1$', f); r += ' ' + f + ': ' + LETTERS.filter((b) => one.test(b)).join('') + ' ' + LETTERS.filter((b) => set.test(b)).join('') + ' ' + LETTERS.filter((b) => not.test(b)).length + ' ' + LETTERS.filter((b) => back.test(a + b)).join(''); }
  console.log(a, r);
}
