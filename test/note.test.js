import test from 'node:test'; import assert from 'node:assert/strict'; import { noteDate } from '../src/quick.js';
const is = (s, text, date) => assert.deepEqual(noteDate(s, '2027-01-02'), { text, date }, s);
test('便利貼的日期', () => {
  is('1/9要先確定pdf', '要先確定pdf', '2027-01-09'); is('1/9 確定PDF', '確定PDF', '2027-01-09'); is('確定PDF 1/9', '確定PDF', '2027-01-09');
  is('1/9（六）確定PDF', '確定PDF', '2027-01-09'); is('1/9前交報名表', '交報名表', '2027-01-09'); is('1/9 前往郵局', '前往郵局', '2027-01-09');
  is('明天 領包裹', '領包裹', '2027-01-03'); is('下週三回覆合作信', '回覆合作信', '2027-01-06'); is('1月9日：印貼紙', '印貼紙', '2027-01-09');
  is('整理 12/31 的發票', '整理 12/31 的發票', null); is('買麥克風', '買麥克風', null); is('1/9', '1/9', null); is('2027 手帳排版', '2027 手帳排版', null);
});
