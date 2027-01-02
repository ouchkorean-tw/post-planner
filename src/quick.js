// 把一段文字拆成發文項目。只用關鍵字規則，不連網、不用 AI。
import { parseDate, today as now, addDays, weekday, valid, make } from './dates.js';
import { timeFor } from './times.js';

const N = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12 };
const WD = '一二三四五六日';
// 全形英數轉半形，字數不變，位置才對得上
const flat = s => s.replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, ' ');
const EDGE = '[\\s,，、。.;；:：+＋&/／|｜()（）【】\\[\\]「」!！~～-]';
const alone = w => new RegExp(`(?<=^|${EDGE})(?:${w})(?=$|${EDGE})`, 'gi');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const TAIL = '(?:\\s*\\([一二三四五六日天]\\))?';
const DATES = [
  [new RegExp(`(?<![\\d/])(\\d{4})[/.-](\\d{1,2})[/.-](\\d{1,2})(?![\\d/])${TAIL}`), m => valid(+m[1], +m[2], +m[3]) ? make(+m[1], +m[2], +m[3]) : null],
  [new RegExp(`(?<![\\d/])(\\d{1,2}/\\d{1,2})(?![\\d/])${TAIL}`), (m, t) => parseDate(m[1], t)],
  [new RegExp(`(?<!\\d)(?:\\d{4}\\s*年\\s*)?\\d{1,2}\\s*月\\s*\\d{1,2}(?:\\s*[日號])?(?!\\d)${TAIL}`), (m, t) => parseDate(m[0].replace(/\s*\(.\)$/, '').replace(/\s/g, ''), t)],
  [/^\d{4}(?=\s|$)/, (m, t) => parseDate(m[0], t)],
  [/(?<=^|\s)(\d{1,2})[號日](?=\s|$)/, (m, t) => parseDate(m[1], t)],
  [/大後天|後天|明天|明日|今天|今日/, (m, t) => addDays(t, { 大後天: 3, 後天: 2, 明天: 1, 明日: 1 }[m[0]] || 0)],
  [/(下下|下|這|本)?個?(?:週|周|星期|禮拜)([一二三四五六日天])/, (m, t) => {
    const w = m[2] === '天' ? 6 : WD.indexOf(m[2]), d = w - weekday(t);
    if (!m[1]) return addDays(t, d < 0 ? d + 7 : d);
    return addDays(t, d + ({ 下: 7, 下下: 14 }[m[1]] || 0));
  }],
];
function findDate(line, t) {
  const hits = DATES.map(([re, f], i) => { const m = line.match(re), date = m && f(m, t); return date && { date, at: m.index, len: m[0].length, i }; }).filter(Boolean);
  // 句首的優先，其次是寫明數字的，最後才是「明天」「週三」
  return hits.find(h => h.at === 0) || hits[0] || null;
}
const PART = '(凌晨|早上|上午|中午|下午|傍晚|晚上|晚間)';
function findTime(line) {
  const fix = (part, h, m) => {
    if (/下午|傍晚|晚/.test(part || '') && h < 12) h += 12; else if (part === '中午' && h < 11) h += 12; else if (/凌晨|早|上午|晚/.test(part || '') && h === 12) h = 0;
    return h < 24 && m < 60 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : null;
  };
  let m;
  if ((m = line.match(new RegExp(`${PART}?\\s*(?<!\\d)(\\d{1,2}):(\\d{2})(?!\\d)\\s*(am|pm)?`, 'i'))) && (m[1] || m[4] || !/9:16/.test(m[0]))) { const v = fix(m[1] || { pm: '下午', am: '上午' }[m[4]?.toLowerCase()], +m[2], +m[3]); if (v) return { time: v, at: m.index, len: m[0].length }; }
  if ((m = line.match(new RegExp(`${PART}\\s*(\\d{1,2}|十[一二]?|[一二兩三四五六七八九])\\s*點(半|\\s*(\\d{1,2})\\s*分)?`)))) { const v = fix(m[1], N[m[2]] || +m[2], m[3] === '半' ? 30 : +(m[4] || 0)); if (v) return { time: v, at: m.index, len: m[0].length }; }
  if ((m = line.match(/(?<!\d)(1[3-9]|2[0-3])\s*點(半)?/))) return { time: fix('', +m[1], m[2] ? 30 : 0), at: m.index, len: m[0].length };
  if ((m = line.match(/(?<![\da-z])(\d{1,2})\s*(am|pm)(?![a-z])/i))) { const v = fix(m[2].toLowerCase() === 'pm' ? '下午' : '上午', +m[1], 0); if (v) return { time: v, at: m.index, len: m[0].length }; }
  return null;
}
const ORDER = ['R', 'G', 'S', 'T', 'YS', 'YL'], YT = '(?<![a-z])(?:youtube|yt)\\s*';
const PLATS = [
  ['YL', new RegExp(`${YT}長(?:影?片)?|長影?片`, 'gi')], ['YS', new RegExp(`${YT}短(?:影[片音]|片)?|(?:${YT})?(?<![a-z])shorts(?![a-z])|短影?片`, 'gi')],
  ['R', /(?<![a-z])reels?(?![a-z])|短影音/gi], ['G', /輪播貼文|輪播|貼文|(?<![a-z])(?:carousel|post)(?![a-z])/gi],
  ['S', /限時動態|限動|(?<![a-z])(?:story|stories)(?![a-z])/gi], ['T', /(?<![a-z])threads?(?![a-z])|發脆|脆文/gi], ['T', alone('脆')],
  ...['R', 'G', 'S', 'T'].map(k => [k, new RegExp(alone(k).source, 'g')]),
];
const DONE = [
  ['cover', /封面(?:已經?)?(?:做好|完成|好)了?|已(?:做|完成)封面/g], ['rec', /已錄音|錄音(?:已?完成|好了)|錄好音了?|已錄好?/g], ['dl', /已下載|下載好了?/g],
  ['sched', /已排[程成]|排程(?:好了|完成)|排好了/g], ['made', /已製作|製作(?:好了|完成)|已做好|做好了/g],
];

const cutYT = ps => ps.some(p => p[0] === 'Y');
function one(first, rest, series, t) {
  let s = flat(first), out = first;
  const cut = (at, len) => { const sp = ' '.repeat(len); s = s.slice(0, at) + sp + s.slice(at + len); out = out.slice(0, at) + sp + out.slice(at + len); };
  const cutAll = re => { let hit = false; for (const m of [...s.matchAll(re)]) { cut(m.index, m[0].length); hit = true; } return hit; };
  const d = findDate(s, t); if (d) cut(d.at, d.len);
  const c = findTime(s); if (c) cut(c.at, c.len);
  const done = DONE.filter(([, re]) => cutAll(re)).map(x => x[0]);
  const platforms = [...new Set(PLATS.filter(([, re]) => cutAll(re)).map(x => x[0]))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  // 只寫 YT、沒寫長短：時間剛好對得上就用那一種，否則請使用者選
  const yt = !platforms.length && cutAll(/(?<![a-z])(?:youtube|yt)(?![a-z])/gi);
  if (cutYT(platforms)) cutAll(alone('youtube|yt'));
  if (yt && d && c) { const fit = ['YS', 'YL'].filter(k => timeFor(k, d.date) === c.time); if (fit.length === 1) platforms.push(fit[0]); }
  cutAll(alone('ig|instagram'));
  // 系列：單獨寫出來的字優先，其次才看夾在句子裡的字；同時符合兩個系列就不猜
  const words = x => [x.name, ...(x.keys || [])].map(w => flat(w).trim()).filter(Boolean).sort((a, b) => b.length - a.length);
  const by = f => series.filter(x => words(x).some(f));
  const solo = by(w => alone(esc(w)).test(s)), low = s.toLowerCase(), inside = by(w => low.includes(w.toLowerCase()));
  const pick = solo.length === 1 ? solo[0] : !solo.length && inside.length === 1 ? inside[0] : null;
  const tidy = x => x.replace(new RegExp(alone('要發|發|要').source, 'g'), ' ').replace(/\s+/g, ' ').replace(/^[\s,，、。;；:：+＋&/／|｜-]+|[\s,，、;；:：+＋&/／|｜-]+$/g, '');
  const before = tidy(out);
  // 摘要不重複寫系列名：只拿掉句尾的，或句首後面還有完整內容的，免得「流行語 3 個」變成「3 個」
  let sum = before;
  if (pick) for (const w of words(pick)) {
    const e = esc(w), tail = sum.replace(new RegExp(`${EDGE}+${e}$`, 'i'), ''), head = sum.replace(new RegExp(`^${e}${EDGE}+(?=\\D{4})`, 'i'), '');
    sum = tidy(tail !== sum ? tail : head);
  }
  return { date: d?.date || null, time: c?.time || null, yt, platforms, series: pick?.id || null, done, summary: sum, caption: rest.join('\n').replace(/^\s*\n|\s+$/g, '') };
}

// 每一行只要用日期開頭就是新的一則；其他行是上一則的文案
export function split(text, t = now()) {
  const segs = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim(), d = line && findDate(flat(line), t);
    if (!segs.length) { if (line) segs.push([line]); }
    else if (d && d.at === 0) segs.push([line]);
    else segs.at(-1).push(raw.trimEnd());
  }
  return segs;
}
export function parseQuick(text, series, t = now(), merged = []) {
  const segs = [];
  split(text, t).forEach((g, i) => merged.includes(i) && segs.length ? segs.at(-1).lines.push(...g) : segs.push({ i, lines: g }));
  return segs.flatMap(({ i, lines }) => {
    const { platforms, time, ...r } = one(lines[0], lines.slice(1), series, t);
    return (platforms.length ? platforms : [null]).map(platform => ({ seg: i, ...r, platform, time: time || timeFor(platform, r.date), auto: !time, done: [...r.done] }));
  });
}

// 便利貼：日期寫在最前面或最後面才算，免得「整理 12/31 的發票」被當成期限
export function noteDate(text, t = now()) {
  const all = text.trim(), d = findDate(flat(all), t), end = d && d.at + d.len;
  if (!d || (d.at > 0 && end < all.length)) return { text: all, date: null };
  const rest = (d.at ? all.slice(0, d.at) : all.slice(end)).replace(/^[\s,，、。:：-]+|[\s,，、:：-]+$/g, '').replace(/^(?:之前|以前|前(?!往|面|台|後))[\s,，]*(?=.)/, '');
  return rest ? { text: rest, date: d.date } : { text: all, date: null };
}
