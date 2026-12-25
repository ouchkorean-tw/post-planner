import test from 'node:test'; import assert from 'node:assert/strict';
import { parseQuick } from '../src/quick.js';
const S = [{ id: 'blue', name: '藍色（韓檢單字）', keys: ['藍色', '單字', '韓檢'] }, { id: 'red', name: '紅色（旅遊）', keys: ['紅色', '旅遊', '機場'] }, { id: 'purple', name: '紫色', keys: ['紫色', '韓劇', '流行語'] }, { id: 'gray', name: '灰色（測驗）', keys: ['灰色', '測驗'] }];
const T = '2026-12-25'; // 星期五
const q = s => parseQuick(s, S, T);
const is = (s, want) => { const [r] = q(s); for (const [k, v] of Object.entries(want)) assert.deepEqual(r[k], v, `${s} → ${k}: ${JSON.stringify(r)}`); };
test('單則', () => {
  is('1/5 reels 咖啡廳點餐 旅遊 已錄音', { date: '2027-01-05', time: '20:00', platform: 'R', series: 'red', summary: '咖啡廳點餐', done: ['rec'] });
  is('明天發限動 數字小測驗', { date: '2026-12-26', platform: 'S', series: 'gray', summary: '數字小測驗', done: [] });
  is('下週三晚上9點 脆 韓劇台詞', { date: '2026-12-30', time: '21:00', platform: 'T', series: 'purple', summary: '韓劇台詞' });
  is('週五 輪播 機場入境', { date: '2026-12-25', platform: 'G', series: 'red', summary: '機場入境' });
  is('週一 G 單字', { date: '2026-12-28', platform: 'G', series: 'blue', summary: '單字' });
  is('１／５（二） ＲＥＥＬＳ 家人稱呼 單字 12:30', { date: '2027-01-05', time: '12:30', platform: 'R', series: 'blue', summary: '家人稱呼' });
  is('咖啡廳單字 threads 1月8日 晚上八點半', { date: '2027-01-08', time: '20:30', platform: 'T', series: 'blue', summary: '咖啡廳單字' });
  is('2027-01-05 限時動態 3號出口怎麼說 旅遊', { date: '2027-01-05', platform: 'S', summary: '3號出口怎麼說' });
  is('1/5 IG 流行語 3 個 封面 9:16', { time: '20:00', platform: null, series: 'purple', summary: '流行語 3 個 封面 9:16' });
  is('1/5 reels 自我介紹 藍色 已製作 已錄音 已下載 封面完成 已排程', { summary: '自我介紹', done: ['cover', 'rec', 'dl', 'sched', 'made'] });
  is('1/5 reels 咖啡廳 還沒製作 旅遊', { done: [] });
});
test('系列字', () => {
  is('1/5 旅遊 咖啡廳點餐 reels', { series: 'red', summary: '咖啡廳點餐' });
  is('1/5 reels 自我介紹 單字 藍色', { series: 'blue', summary: '自我介紹' });
});
test('不確定就留白', () => {
  is('過年後找一天發那個機場的', { date: null, platform: null, series: 'red' });
  is('1/5 reels 韓劇單字', { series: null });
  is('13/45 reels 單字', { date: null });
  is('1/5 reels 打招呼', { series: null, summary: '打招呼' });
});
test('多則與文案', () => {
  const r = q('1/5 reels 咖啡廳點餐 旅遊\n第一行文案\n\n1. 第二行\n1/6 限動 點餐測驗\n1/7 脆 流行語');
  assert.deepEqual(r.map(x => x.date), ['2027-01-05', '2027-01-06', '2027-01-07']);
  assert.equal(r[0].caption, '第一行文案\n\n1. 第二行'); assert.equal(r[1].caption, '');
  assert.deepEqual(q('1/5 reels 限動 單字 今天天氣').map(x => [x.platform, x.summary]), [['R', '今天天氣'], ['S', '今天天氣']]);
  const t = '1/5 reels 單字 倒數\n12/31 前留言就送', m = parseQuick(t, S, T, [1]);
  assert.equal(m.length, 1); assert.equal(m[0].caption, '12/31 前留言就送');
  assert.equal(q('  \n').length, 0);
});
