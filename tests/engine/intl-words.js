// Lists, times from now, names and durations in several languages.
const show = (...a) => console.log(...a), parts = (l) => l.map((p) => p.type + ':' + p.value + (p.unit ? ':' + p.unit : '')).join('|');
const LIST = ['Anna', 'Iris', 'Otto'];
for (const l of ['en', 'en-GB', 'de', 'es', 'it', 'he', 'ja', 'ar', 'hi']) for (const type of ['conjunction', 'disjunction', 'unit']) show(l, type, new Intl.ListFormat(l, { type }).format(LIST), '/', new Intl.ListFormat(l, { type, style: 'narrow' }).format(LIST.slice(0, 2)));
show(new Intl.ListFormat('es').format(['padre', 'hijo']), new Intl.ListFormat('es').format(['agua', 'hielo']), new Intl.ListFormat('es', { type: 'disjunction' }).format(['siete', 'ocho']), new Intl.ListFormat('es', { type: 'disjunction' }).format(['10', '11']));
show(parts(new Intl.ListFormat('en').formatToParts(new Set(['a', 'b', 'c', 'd']))), new Intl.ListFormat('en').format([]) === '', new Intl.ListFormat('en').format(['x']), new Intl.ListFormat('de', { style: 'short' }).resolvedOptions());
for (const l of ['en', 'de', 'fr', 'ru', 'pl', 'ar', 'ja', 'pt-BR']) {
  const a = new Intl.RelativeTimeFormat(l), b = new Intl.RelativeTimeFormat(l, { numeric: 'auto', style: 'short' });
  show(l, [a.format(-1, 'day'), a.format(2, 'weeks'), a.format(5, 'month'), a.format(-1.5, 'hour'), b.format(-1, 'day'), b.format(0, 'year'), b.format(1, 'quarter'), b.format(-21, 'minute')].join('; '));
}
show(parts(new Intl.RelativeTimeFormat('en').formatToParts(-1234.5, 'second')), new Intl.RelativeTimeFormat('en').format(-0, 'day'), new Intl.RelativeTimeFormat('fr').resolvedOptions());
for (const l of ['en', 'de', 'fr', 'ja', 'ru', 'es-MX']) {
  const n = (type, ...codes) => { const f = new Intl.DisplayNames(l, { type }); return codes.map((c) => f.of(c)).join(', '); };
  show(l, n('region', 'US', 'DE', 'JP', '419', 'GB'), '|', n('language', 'en', 'de-AT', 'pt-BR', 'zh-Hant', 'sr-Latn', 'fr-CH'), '|', n('script', 'Latn', 'Cyrl', 'Arab'), '|', n('currency', 'USD', 'eur', 'JPY'), '|', n('dateTimeField', 'year', 'weekOfYear', 'timeZoneName'), '|', n('calendar', 'gregory', 'buddhist'));
}
show(new Intl.DisplayNames('en', { type: 'language', languageDisplay: 'standard' }).of('en-GB'), new Intl.DisplayNames('en', { type: 'region' }).of('QX'), new Intl.DisplayNames('en', { type: 'region', fallback: 'none' }).of('QX'), new Intl.DisplayNames('en', { type: 'region', style: 'short' }).of('US'), new Intl.DisplayNames('de', { type: 'language' }).resolvedOptions());
const d = { hours: 1, minutes: 2, seconds: 3, milliseconds: 40 };
for (const l of ['en', 'fr', 'ja']) for (const style of ['long', 'short', 'narrow', 'digital']) show(l, style, new Intl.DurationFormat(l, { style }).format(d));
show(parts(new Intl.DurationFormat('en').formatToParts({ years: 1, days: 2 })), new Intl.DurationFormat('en', { style: 'digital' }).format({ hours: -1, minutes: -5 }));
const wrong = (f) => { try { show('no error', f()); } catch (e) { show(e.name + ': ' + e.message); } };
wrong(() => Intl.ListFormat('en')); wrong(() => new Intl.ListFormat('en', { type: 'x' })); wrong(() => new Intl.ListFormat('en').format([1])); wrong(() => new Intl.ListFormat('en').format(5));
wrong(() => new Intl.RelativeTimeFormat('en').format(1, 'era')); wrong(() => new Intl.RelativeTimeFormat('en').format(Infinity, 'day')); wrong(() => new Intl.DisplayNames('en')); wrong(() => new Intl.DisplayNames('en', {})); wrong(() => new Intl.DisplayNames('en', { type: 'region' }).of('USAA'));
wrong(() => new Intl.DurationFormat('en').format({ hours: 1, minutes: -1 })); wrong(() => Intl.ListFormat.prototype.format.call({}, [])); wrong(() => new Intl.DisplayNames('en', { type: 'currency' }).of(Symbol()));
show(Object.getOwnPropertyNames(Intl).filter((k) => k !== 'v8BreakIterator').join(), Intl.ListFormat.supportedLocalesOf(['de-AT', 'xx', 'en']));
