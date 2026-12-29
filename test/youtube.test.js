import test from 'node:test'; import assert from 'node:assert/strict';
import { parseQuick } from '../src/quick.js'; import { timeFor } from '../src/times.js';
const S = [{ id: 'blue', name: '藍色（韓檢單字）', keys: ['單字'] }, { id: 'yellow', name: '黃色（遊戲）', keys: ['黃色', '遊戲'] }];
const q = s => parseQuick(s, S, '2026-12-29');
test('YouTube 時間表', () => {
  assert.deepEqual(['2027-01-05', '2027-01-08', '2027-01-10'].map(d => [timeFor('YL', d), timeFor('YS', d)]), [['15:00', '19:00'], ['12:00', '16:00'], ['10:00', '17:00']]);
  assert.equal(timeFor('YL', '2027-01-06'), '20:00'); assert.equal(timeFor('R', '2027-01-05'), '20:00'); assert.equal(timeFor('YL', null), '20:00');
});
test('YouTube 判斷', () => {
  const is = (s, w) => { const r = q(s); assert.equal(r.length, 1, s); for (const k in w) assert.deepEqual(r[0][k], w[k], `${s} ${k} ${JSON.stringify(r[0])}`); };
  is('1/8 YT長片 遊戲 第一單元跟讀', { date: '2027-01-08', time: '12:00', platform: 'YL', series: 'yellow', summary: '第一單元跟讀', auto: true });
  is('1/5 youtube shorts 單字 家人稱呼', { platform: 'YS', time: '19:00', summary: '家人稱呼' });
  is('1/10 短片 YT 家人稱呼', { platform: 'YS', time: '17:00', summary: '家人稱呼' });
  is('1/10 YT 短影音 家人稱呼', { platform: 'YS' }); is('1/10 短影音 家人稱呼', { platform: 'R', time: '20:00' });
  is('1/5 YT長 早上9點 家人稱呼', { platform: 'YL', time: '09:00', auto: false });
  is('1/5 YT 家人稱呼', { platform: null, yt: true, summary: '家人稱呼' }); is('1/5 YT 15:00 家人稱呼', { platform: 'YL' });
  is('1/5 限動 YT影片預告', { platform: 'S', summary: 'YT影片預告' });
  assert.deepEqual(q('1/5 長片 短片 家人').map(x => [x.platform, x.time]), [['YS', '19:00'], ['YL', '15:00']]);
});
