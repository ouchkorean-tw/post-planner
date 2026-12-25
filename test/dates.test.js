import test from 'node:test'; import assert from 'node:assert/strict';
import { parseDate, monthDays, weekday, addMonths, diffDays } from '../src/dates.js';
test('parseDate', () => {
  const b = '2026-12-25';
  for (const [i, o] of [['1/1','2027-01-01'],['0101','2027-01-01'],['101','2027-01-01'],['1','2027-01-01'],['25','2026-12-25'],['26','2026-12-26'],['12/25','2026-12-25'],['12/24','2027-12-24'],['1231','2026-12-31'],['2027/1/1','2027-01-01'],['2027-01-01','2027-01-01'],['20270101','2027-01-01'],['27/1/1','2027-01-01'],['1月1日','2027-01-01'],['2027年1月1日','2027-01-01'],['１／１','2027-01-01'],['2/29','2028-02-29'],['2/30',null],['13/1',null],['',null],['abc',null],['0',null],['32',null]])
    assert.equal(parseDate(i, b), o, i);
  assert.equal(parseDate('31', '2027-02-10'), '2027-03-31');
});
test('month grid starts Monday', () => {
  for (let i = 0, m = '2026-12'; i < 60; i++, m = addMonths(m, 1)) {
    const d = monthDays(m); assert.equal(weekday(d[0]), 0); assert.equal(d.length % 7, 0);
    assert.ok(d.includes(m + '-01')); assert.ok(d.at(-1) >= m + '-28'); assert.ok(d.filter(x => x.startsWith(m)).length >= 28);
  }
  assert.equal(weekday('2027-01-01'), 4); assert.equal(diffDays('2027-01-01', '2026-12-25'), 7);
});
