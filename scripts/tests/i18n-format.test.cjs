const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createFormatter } = require(path.resolve(__dirname, '../../src/main/resources/META-INF/resources/format.js'));

const party = new Date(2027, 2, 5, 20, 0); // 2027-03-05 20:00 local time
// ICU versions differ in the space before AM/PM (U+202F vs U+0020).
const n = text => text.replace(/\s/g, ' ');
const format = (language, region = null, prefs = {}) => createFormatter(() => ({ language, region, prefs }));

test('party date for language en, region US', () => {
  const f = format('en', 'US');
  assert.equal(f.numericDate(party), '03/05/2027');
  assert.equal(n(f.time(party)), '8:00 PM');
});

test('the same party for language de, region AT', () => {
  const f = format('de', 'AT');
  assert.equal(f.numericDate(party), '05.03.2027');
  assert.equal(f.time(party), '20:00');
  assert.match(f.date(party, { day: 'numeric', month: 'long' }), /März/);
});

test('24-hour override keeps English texts', () => {
  const f = format('en', 'US', { timeFormat: 'H24' });
  assert.equal(f.time(party), '20:00');
  assert.equal(n(f.dateTime(party)), 'Mar 5, 2027, 20:00');
  assert.equal(n(format('de', 'AT', { timeFormat: 'H12' }).time(party)), '8:00 PM');
});

test('ISO date override in German; spelled-out dates stay German', () => {
  const f = format('de', 'AT', { dateFormat: 'ISO' });
  assert.equal(f.numericDate(party), '2027-03-05');
  assert.match(f.date(party, { day: 'numeric', month: 'long', year: 'numeric' }), /5\. März 2027/);
  assert.equal(format('en', 'US', { dateFormat: 'DMY' }).numericDate(party), '05.03.2027');
  assert.equal(format('de', 'AT', { dateFormat: 'MDY' }).numericDate(party), '03/05/2027');
});

test('automatic follows a language change', () => {
  let language = 'en';
  const f = createFormatter(() => ({ language, region: null, prefs: {} }));
  const english = f.date(party, { month: 'long' });
  language = 'fr';
  assert.notEqual(f.date(party, { month: 'long' }), english);
  assert.equal(f.date(party, { month: 'long' }), 'mars');
});

test('currency comes from the data, separators from the locale', () => {
  assert.equal(n(format('de', 'AT').currency(15, 'CHF')), 'CHF 15,00');
  assert.equal(format('en', 'US').currency(5, 'EUR'), '€5.00');
  assert.equal(format('ja').currency(500, 'JPY'), '￥500');
  assert.equal(format('en', 'US').currency(5, null), '€5.00', 'legacy data without a currency is EUR');
  assert.equal(format('en', 'US').currency(5, 'XX1'), '5.00 XX1', 'an invalid code does not throw');
});

test('number format region overrides separators only', () => {
  const f = format('en', 'US', { numberRegion: 'DE' });
  assert.equal(f.number(1234.5), '1.234,5');
  assert.equal(n(f.time(party)), '8:00 PM');
});

test('relative time in Czech', () => {
  assert.equal(format('cs').relative(3, 'day'), 'za 3 dny');
  const now = Date.now();
  assert.equal(format('cs').relative(new Date(now + 3 * 24 * 3600 * 1000 + 5000)), 'za 3 dny');
  assert.equal(format('en').relative(-1, 'day'), 'yesterday');
});

test('lists and plurals', () => {
  assert.equal(format('en').list(['Anna', 'Ben', 'Cem']), 'Anna, Ben, and Cem');
  assert.equal(format('de').list(['Anna', 'Ben', 'Cem']), 'Anna, Ben und Cem');
  assert.equal(format('ar').plural(11), 'many');
  assert.equal(format('pl').plural(3), 'few');
});

test('first day of week: region default and explicit override', () => {
  assert.equal(format('en', 'US').weekStart(), 7);
  assert.equal(format('de', 'AT').weekStart(), 1);
  assert.equal(format('en', 'US', { weekStart: 'MON' }).weekStart(), 1);
  assert.match(format('en', 'US', { weekStart: 'SAT' }).locale(), /-u-fw-sat$/);
});

test('formatters are cached per locale and options', () => {
  const f = format('de', 'AT');
  f.time(party); f.time(party); f.time(new Date());
  assert.equal(f.cacheSize(), 1);
  f.numericDate(party);
  assert.equal(f.cacheSize(), 2);
});

test('invalid input does not throw', () => {
  assert.equal(format('de').date('not a date'), '');
  assert.equal(n(format('../../x', 'ZZZ').time(party)), '8:00 PM', 'invalid language falls back to en');
});

test('currency selector helpers: decimals and pinned-first localized list', () => {
  const de = format('de', 'AT');
  assert.equal(de.fractionDigits('JPY'), 0);
  assert.equal(de.fractionDigits('EUR'), 2);
  assert.equal(de.fractionDigits('KWD'), 3);
  const list = de.currencies(['EUR', 'USD', 'CHF']);
  assert.deepEqual(list.slice(0, 3).map(c => c.code), ['EUR', 'USD', 'CHF']);
  assert.equal(list[0].name, 'Euro');
  assert.equal(list.filter(c => c.code === 'EUR').length, 1, 'pinned codes are not repeated');
  const rest = list.slice(3).map(c => c.name);
  assert.deepEqual(rest, [...rest].sort(new Intl.Collator('de', { sensitivity: 'base' }).compare));
  assert.ok(list.length > 100);
});

test('date picker names and clock follow language and time preference', () => {
  const de = format('de', 'AT').calendarNames();
  assert.equal(de.months.longhand[2], 'März');
  assert.equal(de.weekdays.longhand[0], 'Sonntag');
  assert.equal(de.weekdays.shorthand.length, 7);
  assert.equal(format('ru').calendarNames().months.longhand[0], 'январь');
  assert.equal(format('en', 'US').hour12(), true);
  assert.equal(format('de', 'AT').hour12(), false);
  assert.equal(format('en', 'US', { timeFormat: 'H24' }).hour12(), false);
  assert.deepEqual(format('en', 'US').calendarNames().amPM, ['AM', 'PM']);
});
