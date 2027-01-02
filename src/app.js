import * as D from './dates.js';
import { localStore, cloudStore, claudeStore, readLocal, clearLocal } from './store.js';
import { firebaseConfig } from './config.js';
import { parseQuick, noteDate } from './quick.js';
import { timeFor } from './times.js';
import { dropSamples } from './samples.js';

const PLAT = { R: 'Reels', G: '輪播／貼文', S: '限動', T: 'Threads', YS: 'YouTube 短片', YL: 'YouTube 長片' };
// 月曆上的縮寫
const TAG = { YS: 'YT短', YL: 'YT長' }, tag = k => TAG[k] || k;
const VIEWS = [['all', '全部'], ['ig', 'IG', 'RGS'], ['th', '脆', 'T'], ['yt', 'YT', ['YS', 'YL']]];
const groupOf = k => VIEWS.find(v => v[2]?.includes(k)) || VIEWS[0];
const CHECKS = [['made', '已製作'], ['rec', '已錄音'], ['dl', '已下載'], ['cover', '封面'], ['sched', '已排程']];
const SKIP = { R: [], G: [], S: ['rec', 'cover'], T: ['rec', 'dl', 'cover'], YS: [], YL: [] };
const SERIES = [{ id: 'blue', name: '藍色（韓檢單字）', color: '#6E95D6', keys: ['藍色', '單字', '韓檢'] }, { id: 'red', name: '紅色（旅遊）', color: '#C8566E', keys: ['紅色', '旅遊'] }, { id: 'purple', name: '紫色（韓劇／流行語）', color: '#8E6CC8', keys: ['紫色', '韓劇', '流行語'] }, { id: 'gray', name: '灰色（測驗）', color: '#7C828B', keys: ['灰色', '測驗'] }, { id: 'yellow', name: '黃色（遊戲）', color: '#E3B62F', keys: ['黃色', '遊戲'] }];
const CLAUDE = typeof __CLAUDE__ !== 'undefined' && __CLAUDE__;
const SOON = 3;
const withKeys = s => ({ ...s, keys: Array.isArray(s.keys) ? s.keys : SERIES.find(x => x.id === s.id)?.keys || [] });

// 黃色是後來加的：以前存過的系列清單補上一次。gen 表示這份清單存的時候已經有黃色，之後使用者刪掉就不再補
function seriesFrom(list) {
  if (!list?.length) return SERIES;
  const l = list.map(withKeys), y = SERIES.find(s => s.id === 'yellow');
  return l.some(s => s.gen || s.id === 'yellow' || /黃|遊戲/.test(s.name)) ? l : [...l, y];
}
function saveSeries(list) { S.series = list.map(s => ({ ...s, gen: 2 })); store.setSeries(S.series); }
const VIEW = 'ouch-post-planner-view';
const savedView = () => { try { const v = localStorage.getItem(VIEW); return VIEWS.some(x => x[0] === v) ? v : 'all'; } catch { return 'all'; } };

const S = { view: savedView(), notes: new Map(), oldNotes: new Set(), posts: new Map(), series: SERIES, seriesReady: true, ready: false, status: '', month: D.today().slice(0, 7), day: null, post: null, undo: [], today: D.today() };
let store, cloud = null, saver = null, root = document.getElementById('app');
const $ = s => document.querySelector(s);

/* ---------- 小工具 ---------- */
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') e[k] = v;
    else if (k === 'vars') for (const [n, x] of Object.entries(v)) e.style.setProperty(n, x);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false));
  return e;
}
const PATH = { left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', undo: 'M8 5L4 9l4 4M4 9h9a6 6 0 010 12h-3', gear: 'M4 7h9M18 7h2M4 17h2M11 17h9M13 7a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0M6 17a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0', close: 'M6 6l12 12M18 6L6 18', bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', copy: 'M9 9h11v11H9zM15 9V4H4v11h5', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', plus: 'M12 5v14M5 12h14', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', check: 'M6.5 12.5l4 4 7.5-8.5' };
function icon(n) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATH[n]); s.append(p); return s;
}
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (c, to, k) => '#' + rgb(c).map((v, i) => Math.round(v + (to[i] - v) * k).toString(16).padStart(2, '0')).join('');
const lum = c => rgb(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
const toneCache = {};
function tone(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return { '--tint': '#FFFFFF', '--edge': '#C9C4D4', '--deep': '#5C566B' };
  return toneCache[color] ??= (() => {
    const tint = mix(color, [255, 255, 255], .7); let deep = color, k = 0;
    while ((lum(tint) + .05) / (lum(deep) + .05) < 5 && k < 1) deep = mix(color, [20, 16, 32], k += .06);
    return { '--tint': tint, '--edge': mix(color, [255, 255, 255], .35), '--deep': deep, '--solid': color };
  })();
}
const seriesOf = p => S.series.find(s => s.id === p.series);
const items = p => CHECKS.filter(([k]) => !(p.skip || []).includes(k));
function progress(p) { const it = items(p), n = it.filter(([k]) => (p.done || []).includes(k)).length; return { n, of: it.length, ok: n === it.length }; }
// 文字區塊。caption 永遠等於第一塊的文字：舊資料只有 caption，還沒更新的裝置也只會改 caption
const FIRST = '貼文文案';
function textsOf(p) {
  const t = Array.isArray(p.texts) && p.texts.length ? p.texts : [{ id: 'main', name: FIRST, text: '' }];
  return t[0].text === (p.caption || '') ? t : [{ ...t[0], text: p.caption || '' }, ...t.slice(1)];
}
const packTexts = t => ({ texts: t, caption: t[0].text });
const urgent = p => !progress(p).ok && D.diffDays(p.date, S.today) <= SOON;
const byTime = (a, b) => (a.time || '99').localeCompare(b.time || '99') || (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id);
const live = () => [...S.posts.values()].filter(p => !p.deletedAt);
const binned = () => [...S.posts.values()].filter(p => p.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt);
const seen = p => S.view === 'all' || groupOf(p.platform)[0] === S.view;
const onAll = date => live().filter(p => p.date === date).sort(byTime), on = date => onAll(date).filter(seen);
const shownPlats = () => Object.entries(PLAT).filter(([k]) => seen({ platform: k }));
// 時間還是預設值的，換日期或換平台時跟著換成新的預設值；自己改過的時間不動
const shiftTime = (p, date, platform = p.platform) => { const t = timeFor(platform, date); return p.time === timeFor(p.platform, p.date) && p.time !== t ? { time: t } : {}; };
const redate = (p, date) => ({ type: 'patch', id: p.id, patch: { date, ...shiftTime(p, date) } });
const nameOf = p => p.summary?.trim() || PLAT[p.platform] || '未命名';
const wide = () => matchMedia('(min-width:1024px)').matches;
const newId = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);

/* ---------- 變更與復原 ---------- */
const where = o => o.note ? S.notes : S.posts;
function commit(ops, label, undoable = true) {
  const back = ops.map(o => {
    const note = o.note, cur = where(o).get(o.id ?? o.doc.id);
    if (o.type === 'create') return { type: 'remove', note, id: o.doc.id };
    if (o.type === 'remove') return { type: 'create', note, doc: cur };
    return { type: 'patch', note, id: o.id, patch: Object.fromEntries(Object.keys(o.patch).map(k => [k, cur[k] ?? null])) };
  }).reverse();
  if (undoable) { S.undo.push({ ops: back, label }); if (S.undo.length > 50) S.undo.shift(); }
  store.commit(ops);
  if (label) toast(label, undoable);
  $('#undo') && ($('#undo').disabled = !S.undo.length);
}
function undo() {
  flush(); const u = S.undo.pop(); if (!u) return;
  const ops = (u.make ? u.make() : u.ops).filter(o => o.type === 'create' || where(o).has(o.id));
  if (ops.length) store.commit(ops);
  toast('已復原'); render();
}
let toastTimer;
function toast(text, withUndo) {
  $('#toast')?.remove(); clearTimeout(toastTimer);
  const t = h('div', { id: 'toast', role: 'status' }, h('span', {}, text), withUndo && h('button', { onclick: undo }, '復原'));
  ([...document.querySelectorAll('dialog[open]')].at(-1) || document.body).append(t); toastTimer = setTimeout(() => t.remove(), withUndo ? 7000 : 2500);
}
function ask(title, text, options) {
  return new Promise(res => {
    const d = h('dialog', { class: 'ask', 'aria-label': title },
      h('h2', {}, title), text && h('p', {}, text),
      h('div', { class: 'opts' }, options.map(([v, l, c]) => h('button', { class: c || 'btn', onclick: () => { d.returnValue = v; d.close(v); } }, l)), h('button', { class: 'btn quiet', onclick: () => d.close('') }, '取消')));
    d.addEventListener('close', () => { d.remove(); res(d.returnValue || null); });
    d.addEventListener('click', e => e.target === d && d.close(''));
    document.body.append(d); d.showModal();
  });
}

/* ---------- 改期／互換 ---------- */
const older = ym => Promise.resolve(store.ensure?.(ym)), ALL = '0000-00';
const ops0 = (p, date) => { const { time } = shiftTime(p, date); return time ? `，時間改成 ${time}` : ''; };
async function moveTo(id, date) {
  flush(); await older(date.slice(0, 7));
  const p = S.posts.get(id); if (!p || p.deletedAt || p.date === date) return false;
  const from = p.date, there = on(date), here = on(from);
  let ops = [redate(p, date)], msg = `「${nameOf(p)}」移到 ${D.short(date)}${ops0(p, date)}`;
  if (there.length) {
    const opt = there.map(o => ['s:' + o.id, `和「${nameOf(o)}」互換日期`, 'btn main']);
    if (there.length > 1 || here.length > 1) opt.push(['all', `${D.short(from)}和${D.short(date)}整天互換`]);
    opt.push(['add', `放在同一天（共 ${onAll(date).length + 1} 則）`]);
    const a = await ask(`${D.short(date)}已經有內容`, `要怎麼安排「${nameOf(p)}」？`, opt);
    if (!a || !S.posts.has(id)) return false;
    if (a === 'all') { ops = [...on(from).map(o => redate(o, date)), ...on(date).map(o => redate(o, from))]; msg = `${D.short(from)}和${D.short(date)}已互換`; }
    else if (a !== 'add') { const o = S.posts.get(a.slice(2)); if (!o) return false; ops.push(redate(o, from)); msg = `「${nameOf(p)}」和「${nameOf(o)}」已互換日期`; }
  }
  commit(ops, msg); return true;
}

/* ---------- 月曆 ---------- */
function chip(p) {
  const g = progress(p), s = seriesOf(p), hot = urgent(p);
  return h('button', { class: 'chip' + (g.ok ? ' done' : ''), 'data-id': p.id, vars: tone(s?.color), 'aria-label': `${PLAT[p.platform]}，${nameOf(p)}，${g.ok ? '全部完成' : `完成 ${g.n}／${g.of}`}${hot ? '，快到期' : ''}` },
    h('span', { class: 'row' }, h('b', { class: TAG[p.platform] && 'yt' }, tag(p.platform)), p.time && h('time', {}, p.time), h('span', { class: 'prog' + (g.ok ? ' ok' : hot ? ' hot' : '') }, g.ok ? icon('check') : `${hot ? '!' : ''}${g.n}/${g.of}`)),
    h('span', { class: 'sum' }, p.summary || '未填重點'));
}
function renderCal() {
  older(D.monthDays(S.month)[0].slice(0, 7));
  const [y, m] = S.month.split('-').map(Number);
  $('#month').replaceChildren(h('b', {}, `${m}月`), h('span', {}, y));
  const by = {}; for (const p of live().filter(seen)) (by[p.date] ??= []).push(p);
  $('#views').replaceChildren(...VIEWS.map(([k, v]) => h('button', { 'aria-pressed': String(k === S.view), onclick: () => setView(k) }, v)));
  const mine = live().filter(p => seen(p) && p.date.startsWith(S.month)), fin = mine.filter(p => progress(p).ok).length;
  $('#tally').hidden = !mine.length;
  $('#tally').replaceChildren(h('span', {}, `${m}月已完成 `, h('b', {}, `${fin}／${mine.length}`)), h('i', { vars: { '--p': fin / (mine.length || 1) } }));
  $('#grid').replaceChildren(...D.monthDays(S.month).map((d, i) => {
    const list = (by[d] || []).sort(byTime), day = +d.slice(8), max = 4;
    return h('div', { class: 'cell' + (d.slice(0, 7) !== S.month ? ' out' : '') + (d === S.today ? ' today' : '') + (d === S.day ? ' sel' : '') + (i % 7 > 4 ? ' end' : ''), 'data-date': d },
      h('button', { class: 'num', 'aria-label': `${D.short(d)}，${list.length} 則${todosOn(d).length ? `，待辦 ${todosOn(d).length} 件` : ''}` }, h('span', {}, day)), strip(d),
      list.slice(0, max).map(chip), list.length > max && h('span', { class: 'more' }, `還有 ${list.length - max} 則`));
  }));
  $('#legend').replaceChildren(
    h('div', {}, S.series.map(s => h('span', { class: 'key', vars: tone(s.color) }, h('i', {}), s.name))),
    h('div', {}, shownPlats().map(([k, v]) => h('span', { class: 'key' }, h('b', {}, tag(k)), v)), h('span', { class: 'key' }, h('span', { class: 'prog ok' }, icon('check')), '全部完成'), h('span', { class: 'key' }, h('em', {}, '!2/5'), `${SOON} 天內要發，還沒完成`)));
  const st = { synced: '已同步', saving: '同步中…', offline: '離線，連線後會自動同步', local: '只存在這台裝置', memory: '無法儲存，關閉後會消失', stuck: '連線中斷，請重新整理頁面' }[S.status] || '載入中…';
  $('#status').textContent = st; $('#status').dataset.s = S.status;
  $('#undo').disabled = !S.undo.length;
  $('#bin span').textContent = `刪除的貼文（${binned().length}）`;
}

/* ---------- 當日內容 ---------- */
const pending = new Map(); let saveTimer;
function later(id, key, v) { pending.set(id, { ...pending.get(id), [key]: v }); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 500); }
function flush() {
  clearTimeout(saveTimer); if (!pending.size) return;
  const ops = [...pending].filter(([id]) => S.posts.has(id)).map(([id, patch]) => ({ type: 'patch', id, patch }));
  pending.clear(); if (ops.length) store.commit(ops);
}
function patch(id, p) { flush(); store.commit([{ type: 'patch', id, patch: p }]); }

function setView(v) {
  flush(); S.view = v; try { localStorage.setItem(VIEW, v); } catch {}
  built = null; render();
}
// 目前的畫面看不到這些平台時，切到看得到的那一個
function reveal(plats) {
  if (plats.every(k => seen({ platform: k }))) return;
  const g = new Set(plats.map(k => groupOf(k)[0])); setView(g.size === 1 ? [...g][0] : 'all');
}
function openDay(date, id) {
  flush(); S.day = date; S.post = id ?? on(date)[0]?.id ?? null;
  if (date.slice(0, 7) !== S.month && !document.querySelector(`[data-date="${date}"]`)) S.month = date.slice(0, 7);
  built = null; render(); $('#panel .body')?.scrollTo(0, 0);
}
function closeDay() { flush(); const d = S.day; S.day = S.post = null; built = null; render(); document.querySelector(`[data-date="${d}"] .num`)?.focus({ preventScroll: true }); }
function create(platform) {
  const doc = { id: newId(), date: S.day, time: timeFor(platform, S.day), platform, series: S.series[0]?.id || '', summary: '', done: [], skip: SKIP[platform], caption: '', notes: '', createdAt: Date.now() };
  S.post = doc.id; built = null; commit([{ type: 'create', doc }], `已新增 ${PLAT[platform]}`); render();
}
function duplicate(p) {
  flush(); const c = S.posts.get(p.id), doc = { ...c, id: newId(), done: [], createdAt: Date.now() };
  S.post = doc.id; built = null; commit([{ type: 'create', doc }], '已複製成新的一則，勾選已清空'); render();
}
function remove(id) {
  flush(); const p = S.posts.get(id); if (!p || p.deletedAt) return;
  if (S.post === id) { S.post = on(p.date).find(o => o.id !== id)?.id ?? null; built = null; }
  commit([{ type: 'patch', id, patch: { deletedAt: Date.now() } }], `「${nameOf(p)}」移到刪除的貼文`); render();
}
async function copy(text, btn) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const t = h('textarea', { class: 'offscreen', value: text }); document.body.append(t); t.select(); try { ok = document.execCommand('copy'); } catch {} t.remove();
  }
  const l = btn.querySelector('span'); l.textContent = ok ? '已複製' : '請長按文字複製'; btn.classList.toggle('ok', ok);
  setTimeout(() => { l.textContent = '複製'; btn.classList.remove('ok'); }, 1800);
}

let built = null, sync = [];
/* ---------- 便利貼 ---------- */
const md = d => d.slice(5).split('-').map(Number).join('/');
const todos = () => [...S.notes.values()].filter(n => !n.done).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
const late = n => !n.done && !!n.date && n.date < S.today;
// 過期還沒做的算在今天
const todosOn = date => { const t = todos(); return date === S.today ? [...t.filter(late), ...t.filter(n => n.date === date)] : t.filter(n => n.date === date && !late(n)); };
// 還沒有日期欄位的舊待辦：從文字裡讀出來，等使用者下次改到它才一起存
function readNotes(list) {
  S.oldNotes = new Set();
  return new Map((list || []).map(n => { if (n.date !== undefined) return [n.id, n]; S.oldNotes.add(n.id); const c = new Date(n.createdAt || Date.now()); return [n.id, { ...n, ...noteDate(n.text, D.make(c.getFullYear(), c.getMonth() + 1, c.getDate())) }]; }));
}
function notePatch(id, patch) { const n = S.notes.get(id); return { type: 'patch', note: true, id, patch: S.oldNotes.has(id) ? { text: n.text, date: n.date, ...patch } : patch }; }
const tick = (id, done) => S.notes.has(id) && store.commit([notePatch(id, { done, doneAt: done ? Date.now() : 0 })]);
// 格子很窄，開頭的「要先」「記得」不顯示，留位置給重點
const brief = t => t.replace(/^(?:記得要?先?|要先)\s*(?=.{2})/, '');
function strip(date) {
  const t = todosOn(date); if (!t.length) return null;
  return h('div', { class: 'todo' + (late(t[0]) ? ' late' : ''), title: t.map(n => n.text).join('、') }, h('i', {}), h('span', {}, brief(t[0].text)), t.length > 1 && h('b', {}, `+${t.length - 1}`));
}
function dayTasks(date) {
  const list = [...todosOn(date), ...[...S.notes.values()].filter(n => n.done && n.date === date)];
  return list.map(n => h('label', { class: n.done ? 'done' : '' }, h('input', { type: 'checkbox', checked: n.done, onchange: e => tick(n.id, e.target.checked) }), h('span', {}, n.text), late(n) && h('em', {}, `${md(n.date)} 過期`)));
}
function pickDate(n) {
  let ym = (n.date || S.today).slice(0, 7); const cal = h('div', { class: 'mini' });
  const set = date => { d.close(); if (date === n.date || !S.notes.has(n.id)) return; commit([notePatch(n.id, { date })], date ? `「${n.text}」放到 ${D.short(date)}` : `「${n.text}」不放在月曆上`); render(); };
  const draw = () => cal.replaceChildren(...monthGrid(ym, n.date, x => todosOn(x).length, set, k => { ym = D.addMonths(ym, k); draw(); }));
  const d = h('dialog', { class: 'ask', 'aria-label': '選日期' }, h('h2', {}, n.text), cal, h('div', { class: 'opts' }, n.date && h('button', { class: 'btn', onclick: () => set(null) }, '拿掉日期'), h('button', { class: 'btn quiet', onclick: () => d.close() }, '取消')));
  d.addEventListener('close', () => d.remove()); d.addEventListener('click', e => e.target === d && d.close());
  draw(); document.body.append(d); d.showModal();
}
const monthGrid = (ym, cur, has, pick, turn) => [
  h('div', { class: 'mh' }, h('button', { class: 'ib', 'aria-label': '上個月', onclick: () => turn(-1) }, icon('left')), h('span', {}, ym.replace('-', ' 年 ').replace(' 0', ' ') + ' 月'), h('button', { class: 'ib', 'aria-label': '下個月', onclick: () => turn(1) }, icon('right'))),
  h('div', { class: 'mg' }, D.WEEK.map(w => h('i', {}, w)), D.monthDays(ym).map(d => h('button', { class: (d.startsWith(ym) ? '' : 'out ') + (d === cur ? 'on ' : '') + (has(d) ? 'has' : ''), 'aria-label': D.short(d), onclick: () => pick(d) }, +d.slice(8))))];
const NOTE_OPEN = 'ouch-post-planner-note';
let drawNotes = null;
function noteBoard() {
  let open = false; try { open = localStorage.getItem(NOTE_OPEN) === '1'; } catch {}
  const rows = new Map(); let moving = null, skip = false;
  const done = () => [...S.notes.values()].filter(n => n.done).sort((a, b) => b.doneAt - a.doneAt);
  const save = (id, patch) => S.notes.has(id) && store.commit([notePatch(id, patch)]);
  const add = lines => {
    const t0 = Date.now(), top = Math.max(0, ...[...S.notes.values()].map(n => n.order));
    const docs = lines.map(x => x.trim()).filter(Boolean).map((x, i) => ({ id: newId(), ...noteDate(x), done: false, doneAt: 0, order: top + 1 + i, createdAt: t0 + i }));
    if (docs.length) store.commit(docs.map(doc => ({ type: 'create', note: true, doc })));
  };
  const row = id => {
    const cur = () => S.notes.get(id);
    const box = h('input', { type: 'checkbox', onchange: () => tick(id, box.checked) });
    const text = h('button', { class: 'ntext', onclick: () => { if (!skip) edit(); } });
    const when = h('button', { class: 'ndate', onclick: () => pickDate(cur()) });
    const el = h('div', { class: 'nrow' }, h('label', {}, box), text, when, h('button', { class: 'ib', 'aria-label': '刪除', onclick: () => commit([{ type: 'remove', note: true, id }], '已刪除待辦') }, icon('close')));
    const edit = () => {
      const was = cur().text, f = h('input', { class: 'nedit', value: was, 'aria-label': '修改待辦', enterkeyhint: 'done', autocomplete: 'off' }); let over = false;
      const end = keep => { if (over) return; over = true; const v = f.value.trim(); wrap.replaceWith(text); if (!keep || !v || v === was) return; const x = noteDate(v); save(id, { text: x.text, ...(x.date && { date: x.date }) }); };
      // 用表單送出，注音選字時按的 Enter 才不會被當成完成
      const wrap = h('form', { onsubmit: e => { e.preventDefault(); end(true); } }, f);
      f.addEventListener('blur', () => end(true)); f.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } });
      text.replaceWith(wrap); f.focus();
    };
    return { el, set(n) { box.checked = n.done; box.setAttribute('aria-label', n.text); text.textContent = n.text; el.dataset.note = id; el.classList.toggle('done', n.done);
      when.replaceChildren(n.date ? md(n.date) + (late(n) ? ' 過期' : '') : icon('cal')); when.className = 'ndate' + (n.date ? ' set' : '') + (late(n) ? ' late' : ''); when.setAttribute('aria-label', n.date ? `日期 ${D.short(n.date)}，點一下修改` : '放到月曆上'); } };
  };
  const list = h('div', { class: 'nlist' }), old = h('div', { class: 'nlist' });
  const field = h('input', { id: 'n-new', placeholder: '例如：1/9 確定PDF', 'aria-label': '新增待辦', autocomplete: 'off', enterkeyhint: 'enter', onpaste: e => { const t = (e.clipboardData?.getData('text') || '').split(/\r?\n/).filter(x => x.trim()); if (t.length > 1) { e.preventDefault(); add(t); } } });
  const form = h('form', { class: 'nadd', onsubmit: e => { e.preventDefault(); add([field.value]); field.value = ''; field.focus(); } }, field, h('button', { class: 'btn' }, '加入'));
  const info = h('span', {}), clear = h('button', { class: 'link', onclick: () => { const d = done(); if (d.length) commit(d.map(n => ({ type: 'remove', note: true, id: n.id })), `已清掉 ${d.length} 件`); } });
  const head = h('button', { class: 'nhead', onclick: () => { open = !open; try { localStorage.setItem(NOTE_OPEN, open ? '1' : ''); } catch {} draw(); } }, h('b', {}, '便利貼'), info, icon('down'));
  const body = h('div', { class: 'nbody' }, list, form, old, clear), box = h('section', { id: 'note', 'aria-label': '便利貼' }, head, body);
  const fill = (into, items) => items.forEach((n, i) => { if (!rows.has(n.id)) rows.set(n.id, row(n.id)); const r = rows.get(n.id); r.set(n); if (into.children[i] !== r.el) into.insertBefore(r.el, into.children[i] || null); });
  const draw = () => {
    if (moving) return; const t = todos(), d = done();
    for (const [id, r] of rows) if (!S.notes.has(id)) { r.el.remove(); rows.delete(id); }
    fill(list, t); fill(old, d);
    info.textContent = t.length ? `還有 ${t.length} 件${open ? '' : `｜${t[0].date ? md(t[0].date) + ' ' : ''}${t[0].text}`}` : d.length ? '都做完了' : '記下發文以外的事';
    body.hidden = !open; box.classList.toggle('open', open); head.setAttribute('aria-expanded', String(open));
    clear.hidden = !d.length; clear.textContent = `清掉已完成（${d.length}）`;
  };

  // 排順序：手機長按，電腦直接拖
  const lift = el => { moving = el; el.classList.add('moving'); navigator.vibrate?.(12); };
  const carry = y => { const next = [...list.children].find(c => c !== moving && (r => y < r.top + r.height / 2)(c.getBoundingClientRect())); if (moving.nextElementSibling !== (next || null)) list.insertBefore(moving, next || null); };
  const drop = ok => {
    const el = moving, id = el.dataset.note, at = e => S.notes.get(e?.dataset.note)?.order, a = at(el.previousElementSibling), b = at(el.nextElementSibling); el.classList.remove('moving'); moving = null;
    const order = a == null ? (b ?? 1) - 1 : b == null ? a + 1 : (a + b) / 2, moved = todos().map(n => n.id).join() !== [...list.children].map(e => e.dataset.note).join();
    if (ok && moved) save(id, { order }); draw();
  };
  const grab = e => { const el = e.target.closest('.nrow'); return el && el.parentNode === list && !e.target.closest('label,.ib,.ndate,form') ? el : null; };
  list.addEventListener('touchstart', e => {
    const el = grab(e); if (!el || e.touches.length > 1 || moving) return; const t0 = e.touches[0], node = e.target, timer = setTimeout(() => lift(el), 380);
    const mv = ev => { const t = ev.touches[0]; if (moving) { ev.preventDefault(); carry(t.clientY); } else if (Math.hypot(t.clientX - t0.clientX, t.clientY - t0.clientY) > 9) end(); };
    const up = ev => { if (moving) { ev.preventDefault(); drop(ev.type === 'touchend'); } end(); };
    const end = () => { clearTimeout(timer); node.removeEventListener('touchmove', mv); node.removeEventListener('touchend', up); node.removeEventListener('touchcancel', up); };
    node.addEventListener('touchmove', mv, { passive: false }); node.addEventListener('touchend', up, { passive: false }); node.addEventListener('touchcancel', up);
  }, { passive: true });
  list.addEventListener('pointerdown', e => {
    const el = grab(e); if (!el || e.pointerType === 'touch' || e.button) return; const y0 = e.clientY;
    const mv = ev => { if (!moving && Math.abs(ev.clientY - y0) > 6) lift(el); if (moving) carry(ev.clientY); };
    const up = ev => { if (moving) { skip = true; setTimeout(() => skip = false); drop(ev.type === 'pointerup'); } removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  list.addEventListener('contextmenu', e => grab(e) && e.preventDefault());
  drawNotes = draw; draw(); return box;
}

function renderPanel() {
  const panel = $('#panel'), open = !!S.day;
  document.body.classList.toggle('open', open); panel.inert = !open;
  if (!open) { if (wide()) panel.replaceChildren(h('p', { class: 'hint' }, '點月曆上的日期，這裡會顯示詳細內容。')); built = null; return; }
  const list = on(S.day);
  if (!list.some(p => p.id === S.post)) S.post = list[0]?.id ?? null;
  const key = S.day + '|' + S.post + '|' + S.view;
  if (built !== key) { build(panel); built = key; }
  const n = D.diffDays(S.day, S.today);
  $('#dayTitle').replaceChildren(D.short(S.day), h('small', {}, n === 0 ? '今天' : n === 1 ? '明天' : n > 0 ? `${n} 天後` : `${-n} 天前`));
  const tasks = dayTasks(S.day); $('#tasks').hidden = !tasks.length; $('#tasks').replaceChildren(...tasks);
  $('#tabs').replaceChildren(...list.map(p => h('button', { class: 'tab' + (progress(p).ok ? ' done' : ''), role: 'tab', 'aria-selected': String(p.id === S.post), vars: tone(seriesOf(p)?.color), onclick: () => { flush(); S.post = p.id; render(); } }, h('b', {}, tag(p.platform)), nameOf(p), progress(p).ok && h('span', { class: 'prog ok', role: 'img', 'aria-label': '全部完成' }, icon('check')))));
  const hid = onAll(S.day).filter(p => !seen(p));
  $('#others').hidden = !hid.length;
  $('#others').replaceChildren(`另外還有 ${hid.length} 則（${VIEWS.filter(v => hid.some(p => groupOf(p.platform) === v)).map(v => v[1]).join('、')}）`, h('button', { class: 'link', onclick: () => setView('all') }, '顯示全部'));
  $('#tabs').hidden = !list.length;
  const p = S.posts.get(S.post); if (p) sync.forEach(f => f(p));
}
function build(panel) {
  sync = [];
  const p = S.posts.get(S.post), id = p?.id;
  const add = h('div', { class: 'add' }, h('span', {}, p ? '這天再加一則' : '這天還沒有安排，要發什麼？'), h('div', {}, shownPlats().map(([k, v]) => { const t = timeFor(k, S.day); return h('button', { class: 'btn', onclick: () => create(k) }, h('b', {}, tag(k)), TAG[k] ? t : v); })));
  panel.replaceChildren(
    h('header', {}, h('h2', { id: 'dayTitle' }), h('button', { class: 'ib', 'aria-label': '關閉', onclick: closeDay }, icon('close'))),
    h('div', { id: 'tasks', role: 'group', 'aria-label': '當天待辦', hidden: true }), h('div', { id: 'tabs', role: 'tablist' }), h('p', { id: 'others', hidden: true }),
    h('div', { class: 'body' }, p && editor(id), add));
}
function textField(el, id, key) {
  el.addEventListener('input', () => later(id, key, el.value));
  el.addEventListener('blur', flush);
  sync.push(p => { if (document.activeElement !== el && !pending.get(id)?.[key] && el.value !== (p[key] || '')) el.value = p[key] || ''; });
  return el;
}
const folded = new Set();
function textBlocks(id) {
  const now = () => pending.get(id)?.texts || textsOf(S.posts.get(id)), nodes = new Map();
  const box = h('div', { class: 'blks' }), names = h('div', { class: 'names', hidden: true });
  const save = t => { flush(); store.commit([{ type: 'patch', id, patch: packTexts(t) }]); };
  const edit = (bid, o) => { const t = now().map(b => b.id === bid ? { ...b, ...o } : b); later(id, 'texts', t); later(id, 'caption', t[0].text); };
  const move = (bid, by) => { const t = [...now()], i = t.findIndex(b => b.id === bid), j = i + by; if (i < 0 || j < 0 || j >= t.length) return; [t[i], t[j]] = [t[j], t[i]]; save(t); };
  const del = bid => {
    const t = now(), i = t.findIndex(b => b.id === bid), gone = t[i]; if (i < 0 || t.length < 2) return;
    save(t.filter(b => b !== gone));
    // 復原時只把這一塊放回去，之後打的字不受影響
    S.undo.push({ make: () => { const p = S.posts.get(id); if (!p) return []; const c = [...textsOf(p)]; c.splice(Math.min(i, c.length), 0, gone); return [{ type: 'patch', id, patch: packTexts(c) }]; } });
    toast(`已刪除「${gone.name || '文字區塊'}」`, true); renderCal();
  };
  const block = bid => {
    const name = h('input', { class: 't-name', autocomplete: 'off', placeholder: '區塊名稱', 'aria-label': '區塊名稱', onblur: flush, oninput: () => edit(bid, { name: name.value }) });
    const text = h('textarea', { class: 't-text', placeholder: '在這裡寫文字', onblur: flush, oninput: () => edit(bid, { text: text.value }) });
    const cp = h('button', { class: 'btn copy', onclick: () => text.value ? copy(text.value, cp) : toast('這一塊還沒有文字') }, icon('copy'), h('span', {}, '複製'));
    const fold = h('button', { class: 'ib fold', onclick: () => { folded.has(bid) ? folded.delete(bid) : folded.add(bid); draw(S.posts.get(id)); } }, icon('down'));
    const peek = h('p', { class: 'peek' });
    const up = h('button', { class: 'btn', onclick: () => move(bid, -1) }, icon('up'), '上移'), down = h('button', { class: 'btn', onclick: () => move(bid, 1) }, icon('down'), '下移'), rm = h('button', { class: 'btn danger', onclick: () => del(bid) }, '刪除');
    const tools = h('div', { class: 'acts' }, up, down, rm);
    const el = h('div', { class: 'blk' }, h('div', { class: 'lab' }, fold, name, cp), peek, text, tools);
    return { el, name, text, set(b, i, n) {
      const shut = folded.has(bid);
      if (document.activeElement !== name && name.value !== b.name) name.value = b.name;
      if (document.activeElement !== text && text.value !== b.text) text.value = b.text;
      text.rows = i ? 5 : 9; text.hidden = shut; tools.hidden = shut || n < 2; peek.hidden = !shut; peek.textContent = b.text.trim().split('\n')[0] || '（還沒有文字）';
      el.classList.toggle('shut', shut); fold.setAttribute('aria-expanded', String(!shut)); fold.setAttribute('aria-label', `${shut ? '展開' : '收起'}${b.name || '文字區塊'}`);
      up.disabled = !i; down.disabled = i === n - 1;
    } };
  };
  const draw = p => {
    if (!p) return; const t = pending.get(id)?.texts || textsOf(p), ids = new Set(t.map(b => b.id));
    for (const [k, n] of nodes) if (!ids.has(k)) { n.el.remove(); nodes.delete(k); }
    t.forEach((b, i) => {
      if (!nodes.has(b.id)) nodes.set(b.id, block(b.id));
      const n = nodes.get(b.id); n.set(b, i, t.length); if (box.children[i] !== n.el) box.insertBefore(n.el, box.children[i] || null); // 順序沒變就不動，游標才不會跑掉
    });
  };
  const add = name => {
    const b = { id: newId(), name, text: '' }; names.hidden = true; save([...now(), b]); draw({ ...S.posts.get(id), ...packTexts(now().some(x => x.id === b.id) ? now() : [...now(), b]) });
    const n = nodes.get(b.id); (name ? n.text : n.name).focus(); n.el.scrollIntoView({ block: 'nearest' });
  };
  const suggest = () => {
    const used = now().map(b => b.name), th = Math.max(1, ...used.map(x => +(x.match(/^Threads 第 (\d+) 則$/)?.[1] || 0)));
    names.replaceChildren(h('span', {}, '這一塊要放什麼？'), ...(TAG[S.posts.get(id)?.platform] ? ['影片標題', '說明欄', '置頂留言'] : ['IG 文案', '置頂留言', '限動文字', `Threads 第 ${th + 1} 則`]).filter(x => !used.includes(x)).map(x => h('button', { class: 'btn', onclick: () => add(x) }, x)), h('button', { class: 'btn', onclick: () => add('') }, '自己取名'));
  };
  sync.push(draw);
  return h('div', { class: 'f' }, box, h('button', { class: 'btn addblk', onclick: () => { suggest(); names.hidden = !names.hidden; } }, icon('plus'), '新增文字區塊'), names);
}
function editor(id) {
  const cur = () => S.posts.get(id);
  const seg = Object.entries(PLAT).map(([k, v]) => h('button', { onclick: () => { const p = cur(), same = String(p.skip || []) === String(SKIP[p.platform]); patch(id, { platform: k, ...shiftTime(p, p.date, k), ...(same && { skip: SKIP[k] }) }); reveal([k]); if (S.post !== id) { S.post = id; built = null; render(); } } }, h('b', {}, tag(k)), TAG[k] ? '' : v));
  sync.push(p => seg.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.keys(PLAT)[i] === p.platform))));

  const sw = h('div', { class: 'swatches', role: 'group', 'aria-label': '系列' });
  sync.push(p => sw.replaceChildren(...S.series.map(s => h('button', { vars: tone(s.color), 'aria-pressed': String(s.id === p.series), onclick: () => patch(id, { series: s.id }) }, s.name))));

  const err = h('p', { class: 'err', role: 'alert' }), cal = h('div', { class: 'mini', hidden: true }); let calMonth;
  const go = async d => { err.textContent = ''; if (d === cur().date) { date.value = D.slash(d); return; } if (await moveTo(id, d)) { S.day = d; S.post = id; if (!d.startsWith(S.month)) S.month = d.slice(0, 7); built = null; render(); } else if (cur()) date.value = D.slash(cur().date); };
  const date = h('input', { id: 'f-date', inputmode: 'text', autocomplete: 'off', enterkeyhint: 'done', placeholder: '1/1', onfocus: e => e.target.select(),
    onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.target.blur(); } },
    onchange: () => { const d = D.parseDate(date.value); if (d) go(d); else err.textContent = '看不懂這個日期。可以輸入 1/1、0101 或 2027/1/1。'; } });
  sync.push(p => { if (document.activeElement !== date && !err.textContent) date.value = D.slash(p.date); });
  const drawCal = () => { older(calMonth); cal.replaceChildren(...monthGrid(calMonth, cur().date, d => on(d).length, d => { cal.hidden = true; go(d); }, n => { calMonth = D.addMonths(calMonth, n); drawCal(); })); };
  const pick = h('button', { class: 'btn', 'aria-label': '選日期', onclick: () => { cal.hidden = !cal.hidden; calMonth = cur().date.slice(0, 7); if (!cal.hidden) drawCal(); } }, icon('cal'));
  const time = h('input', { id: 'f-time', type: 'time', onchange: () => patch(id, { time: time.value }) });
  sync.push(p => { if (document.activeElement !== time) time.value = p.time || ''; });

  const checks = h('div', { class: 'checks' }), edit = h('button', { class: 'link', onclick: () => { editing = !editing; draw(cur()); } }); let editing = false;
  const flip = (k, key, order) => { const p = cur(), v = p[key] || [], nx = v.includes(k) ? v.filter(x => x !== k) : [...v, k]; patch(id, { [key]: CHECKS.map(c => c[0]).filter(x => nx.includes(x)) }); };
  const bar = h('span', { class: 'count' });
  const draw = p => {
    const focus = document.activeElement?.dataset?.k, g = progress(p);
    bar.textContent = g.ok ? '全部完成' : `${g.n}/${g.of}`; bar.className = 'count' + (g.ok ? ' ok' : urgent(p) ? ' hot' : '');
    edit.textContent = editing ? '完成調整' : '調整項目';
    checks.replaceChildren(...(editing ? CHECKS : items(p)).map(([k, l]) => { const v = editing ? !(p.skip || []).includes(k) : (p.done || []).includes(k); return h('label', { class: editing ? 'sw' : '' }, h('input', { type: 'checkbox', checked: v, 'data-k': k, onchange: () => flip(k, editing ? 'skip' : 'done') }), h('span', {}, editing ? `需要「${l}」` : l)); }));
    if (focus) checks.querySelector(`[data-k="${focus}"]`)?.focus();
  };
  sync.push(draw);

  return h('div', { class: 'editor' },
    h('div', { class: 'seg', role: 'group', 'aria-label': '平台' }, seg), sw,
    h('div', { class: 'f' }, h('label', { for: 'f-sum' }, '重點摘要', h('small', {}, '顯示在月曆上，手機約 8 個字')), textField(h('input', { id: 'f-sum', autocomplete: 'off', placeholder: '例如：自我介紹' }), id, 'summary')),
    h('div', { class: 'when' }, h('div', { class: 'f' }, h('label', { for: 'f-date' }, '日期'), h('div', { class: 'dt' }, date, pick)), h('div', { class: 'f' }, h('label', { for: 'f-time' }, '時間'), time)), err, cal,
    h('div', { class: 'f' }, h('div', { class: 'lab' }, h('span', {}, '進度'), bar, edit), checks),
    textBlocks(id),
    h('div', { class: 'f' }, h('label', { for: 'f-note' }, '備註', h('small', {}, '不會一起複製')), textField(h('textarea', { id: 'f-note', rows: 3, placeholder: '提醒自己的事' }), id, 'notes')),
    h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => duplicate(cur()) }, '複製成新的一則'), h('button', { class: 'btn danger', onclick: () => remove(id) }, '刪除')));
}

/* ---------- 刪除的貼文 ---------- */
let drawBin = null;
function openBin() {
  flush(); const body = h('div', { class: 'cards' }), shown = new Set();
  const card = p => {
    const s = seriesOf(p), g = progress(p), texts = textsOf(p).filter(b => b.text), more = texts.length || p.notes;
    return h('div', { class: 'card', vars: tone(s?.color) },
      h('div', { class: 'chead' }, h('b', {}, D.slash(p.date)), h('span', { class: 'meta' }, h('span', {}, PLAT[p.platform]), h('span', {}, s ? s.name : '沒有系列'), h('span', {}, g.ok ? '全部完成' : `${g.n}/${g.of}`))),
      h('p', { class: 'csum' }, p.summary?.trim() || '（沒有摘要）'),
      more && h('button', { class: 'link', 'aria-expanded': String(shown.has(p.id)), onclick: () => { shown.has(p.id) ? shown.delete(p.id) : shown.add(p.id); draw(); } }, shown.has(p.id) ? '收起' : '看文案'),
      more && shown.has(p.id) && h('div', { class: 'cedit' }, texts.map(b => { const cp = h('button', { class: 'btn', onclick: () => copy(b.text, cp) }, icon('copy'), h('span', {}, '複製')); return [h('div', { class: 'lab' }, b.name || '文字區塊', cp), h('p', { class: 'full' }, b.text)]; }).flat(), p.notes && h('p', { class: 'full' }, '備註：' + p.notes)),
      h('div', { class: 'acts' },
        h('button', { class: 'btn main', onclick: () => { commit([{ type: 'patch', id: p.id, patch: { deletedAt: null } }], `「${nameOf(p)}」放回 ${D.short(p.date)}`); reveal([p.platform]); render(); } }, '放回月曆'),
        h('button', { class: 'btn danger', onclick: async () => { if (await ask(`永久刪除「${nameOf(p)}」？`, '文案和備註會一起刪掉，救不回來。', [['y', '永久刪除', 'btn danger']])) wipe([p]); } }, '永久刪除')));
  };
  const wipe = ps => { const ids = ps.filter(p => S.posts.get(p.id)?.deletedAt); if (ids.length) commit(ids.map(p => ({ type: 'remove', id: p.id })), `已永久刪除 ${ids.length} 則`, false); render(); };
  const all = h('button', { class: 'btn danger', onclick: async () => { const ps = binned(); if (await ask(`全部清空，共 ${ps.length} 則？`, '這些貼文會永久刪除，救不回來。', [['y', '全部清空', 'btn danger']])) wipe(ps); } }, '全部清空');
  const draw = () => { const ps = binned(), y = d.scrollTop; body.replaceChildren(...(ps.length ? ps.map(card) : [h('p', {}, '目前沒有刪除的貼文。刪掉的內容會先收在這裡，可以放回月曆。')])); all.hidden = !ps.length; d.scrollTop = y; };
  const d = h('dialog', { class: 'set', 'aria-label': '刪除的貼文' }, h('header', {}, h('h2', {}, '刪除的貼文'), h('button', { class: 'ib', 'aria-label': '關閉', onclick: () => d.close() }, icon('close'))), body, h('div', { class: 'acts wipe' }, all));
  d.addEventListener('close', () => { drawBin = null; d.remove(); }); d.addEventListener('click', e => e.target === d && d.close());
  document.body.append(d); drawBin = draw; draw(); d.showModal();
}

/* ---------- 快速輸入 ---------- */
const DRAFT = 'ouch-post-planner-draft';
const draft = v => { try { if (v === undefined) return localStorage.getItem(DRAFT) || ''; localStorage.setItem(DRAFT, v); } catch {} return ''; };
function quickBar() {
  const fit = () => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 3, innerHeight * .4) + 'px'; go.disabled = !t.value.trim(); };
  const t = h('textarea', { id: 'q-text', rows: 1, value: draft(), 'aria-label': '快速輸入', placeholder: '例如：1/5 reels 咖啡廳點餐 旅遊', oninput: () => { draft(t.value); fit(); } });
  const go = h('button', { class: 'btn main' }, '判斷');
  requestAnimationFrame(fit);
  return h('form', { id: 'quick', onsubmit: e => { e.preventDefault(); if (t.value.trim()) review(t.value, () => { t.value = ''; draft(''); fit(); }); } }, t, go);
}
function review(text, finish) {
  let merged = [], list;
  const body = h('div', { class: 'cards' }), err = h('p', { class: 'err', role: 'alert' }), add = h('button', { class: 'btn main', onclick: () => {
    const bad = list.filter(lack);
    if (bad.length) { bad.forEach(x => x.open = true); draw(); err.textContent = `還有 ${bad.length} 則沒選好，請看黃色標示。`; body.querySelector('.need')?.scrollIntoView({ block: 'center' }); return; }
    const t0 = Date.now(), docs = list.map((x, i) => ({ id: newId(), date: x.date, time: x.time, platform: x.platform, series: x.series, summary: x.summary, done: x.done, skip: SKIP[x.platform].filter(k => !x.done.includes(k)), caption: x.caption, notes: '', createdAt: t0 + i }));
    d.close(); finish(); const first = docs.map(x => x.date).sort()[0]; S.month = first.slice(0, 7); if (wide()) { S.day = first; S.post = docs.find(x => x.date === first).id; built = null; }
    commit(docs.map(doc => ({ type: 'create', doc })), docs.length > 1 ? `已加入 ${docs.length} 則` : `已加入 ${D.short(first)}`); reveal(docs.map(x => x.platform)); render();
    document.querySelector(`[data-date="${first}"]`)?.scrollIntoView({ block: 'center' });
  } });
  const lack = x => !x.date || !x.platform || !x.series;
  const read = () => { list = parseQuick(text, S.series, D.today(), merged); list.forEach(x => x.open = lack(x)); draw(); };
  const card = (x, i) => {
    const s = S.series.find(k => k.id === x.series), n = x.date ? onAll(x.date).length : 0, set = o => { Object.assign(x, o); if (x.auto) x.time = timeFor(x.platform, x.date); err.textContent = ''; draw(); };
    const label = (ok, word) => h('span', { class: 'ql' + (ok ? '' : ' need') }, ok ? word : `請選${word}`);
    const date = h('input', { id: `q-date-${i}`, value: x.date ? D.slash(x.date) : '', placeholder: '1/5', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': '日期', onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.target.blur(); } }, onchange: () => { const v = D.parseDate(date.value); if (v) set({ date: v }); else { err.textContent = '看不懂這個日期。可以輸入 1/1、0101 或 2027/1/1。'; } } });
    return h('div', { class: 'card', vars: tone(s?.color) },
      h('button', { class: 'chead', 'aria-expanded': String(x.open), onclick: () => set({ open: !x.open }) },
        h('b', {}, x.date ? D.short(x.date) : '日期？'), h('u', {}, x.open ? '收起' : '修改'), h('span', { class: 'meta' }, h('span', {}, x.time), h('span', {}, x.platform ? PLAT[x.platform] : x.yt ? 'YouTube 長片或短片？' : '平台？'), h('span', {}, s ? s.name : '系列？'))),
      h('p', { class: 'csum' }, x.summary || '（沒有摘要）'),
      x.done.length > 0 && h('p', { class: 'cnote' }, '✓ ' + CHECKS.filter(c => x.done.includes(c[0])).map(c => c[1]).join('、')),
      x.caption && h('p', { class: 'cnote cap' }, '文案：' + x.caption),
      n > 0 && h('p', { class: 'cnote' }, `這天已經有 ${n} 則，會放在同一天。`),
      x.open && h('div', { class: 'cedit' },
        label(x.date, '日期'), h('div', { class: 'when' }, date, h('input', { id: `q-time-${i}`, type: 'time', value: x.time, 'aria-label': '時間', onchange: e => { x.time = e.target.value; x.auto = false; draw(); } })),
        label(x.platform, x.yt && !x.platform ? '長片或短片' : '平台'), h('div', { class: 'seg' }, Object.entries(PLAT).filter(([k]) => !x.yt || TAG[k]).map(([k, v]) => h('button', { 'aria-pressed': String(k === x.platform), onclick: () => set({ platform: k }) }, h('b', {}, tag(k)), TAG[k] ? '' : v))),
        label(x.series, '系列'), h('div', { class: 'swatches' }, S.series.map(k => h('button', { vars: tone(k.color), 'aria-pressed': String(k.id === x.series), onclick: () => set({ series: k.id }) }, k.name))),
        h('span', { class: 'ql' }, '重點摘要'), h('input', { id: `q-sum-${i}`, value: x.summary, 'aria-label': '重點摘要', onchange: e => { x.summary = e.target.value.trim(); draw(); } }),
        h('span', { class: 'ql' }, '已完成'), h('div', { class: 'ticks' }, CHECKS.map(([k, l]) => h('button', { 'aria-pressed': String(x.done.includes(k)), onclick: () => set({ done: x.done.includes(k) ? x.done.filter(v => v !== k) : [...x.done, k] }) }, l))),
        h('div', { class: 'acts' }, x.seg > 0 && !merged.length && list.length > 1 && h('button', { class: 'btn', onclick: () => { merged = [x.seg]; read(); } }, '這是上一則的文案'), list.length > 1 && h('button', { class: 'btn danger', onclick: () => { list.splice(i, 1); draw(); } }, '不要這則'))));
  };
  const draw = () => { const y = d.scrollTop; body.replaceChildren(...list.map(card)); add.textContent = `加入 ${list.length} 則`; d.scrollTop = y; };
  const d = h('dialog', { class: 'set review', 'aria-label': '確認內容' },
    h('header', {}, h('h2', {}, '這樣對嗎？'), h('button', { class: 'ib', 'aria-label': '關閉', onclick: () => d.close() }, icon('close'))), body, h('div', { class: 'foot' }, err, add));
  d.addEventListener('close', () => d.remove()); document.body.append(d); read(); d.showModal(); add.focus();
}

/* ---------- 設定 ---------- */
function settings() {
  flush(); let list = S.series.map(s => ({ ...s }));
  const rows = h('div', { class: 'series' }), ok = S.seriesReady;
  const save = () => { saveSeries(list); built = null; render(); };
  const draw = () => rows.replaceChildren(...list.map(s => h('div', {},
    h('input', { type: 'color', value: s.color, disabled: !ok, 'aria-label': `${s.name}的顏色`, onchange: e => { s.color = e.target.value; save(); } }),
    h('input', { value: s.name, disabled: !ok, 'aria-label': '系列名稱', onchange: e => { s.name = e.target.value.trim() || s.name; e.target.value = s.name; save(); } }),
    h('button', { class: 'ib', disabled: !ok || list.length < 2, 'aria-label': `刪除${s.name}`, onclick: async () => { await older(ALL); const n = live().filter(p => p.series === s.id).length; if (n && !await ask(`刪除「${s.name}」？`, `有 ${n} 則內容用這個系列，刪除後會變成白底，內容不會不見。`, [['y', '刪除系列', 'btn danger']])) return; list = list.filter(x => x !== s); save(); draw(); } }, icon('close')),
    h('input', { class: 'keys', value: s.keys.join('、'), disabled: !ok, placeholder: '關鍵字，例如：機場、交通卡', 'aria-label': `${s.name}的關鍵字`, onchange: e => { s.keys = [...new Set(e.target.value.split(/[、,，;；\n]+/).map(x => x.trim()).filter(Boolean))]; e.target.value = s.keys.join('、'); save(); } }))));
  draw();
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    let v; try { v = clean(JSON.parse(await f.text())); } catch { return toast('這不是發文進度表的備份檔'); }
    if (!await ask('匯入備份？', `備份裡有 ${v.posts.length} 則${v.notes.length ? `、便利貼 ${v.notes.length} 件` : ''}。同一則會換成備份的內容，其他的會保留。`, [['y', '匯入', 'btn main']])) return;
    bring(v); d.close();
  } });
  const d = h('dialog', { class: 'set', 'aria-label': '設定' },
    h('header', {}, h('h2', {}, '設定'), h('button', { class: 'ib', 'aria-label': '關閉', onclick: () => d.close() }, icon('close'))),
    h('h3', {}, '系列、顏色和關鍵字'), h('p', {}, '快速輸入看到這些關鍵字，就會歸到那個系列。用頓號分開。'), !ok && h('p', {}, '連上網路後才能修改系列。'), rows,
    h('button', { class: 'btn', disabled: !ok, onclick: () => { list.push({ id: newId(), name: '新系列', color: '#5FA88F', keys: [] }); save(); draw(); } }, icon('plus'), '新增系列'),
    h('h3', {}, '備份'), h('p', {}, '把所有內容存成一個檔案，之後可以匯入。'),
    h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: backup }, '匯出備份'), h('button', { class: 'btn', onclick: () => file.click() }, '匯入備份')), file,
    cloud && h('h3', {}, '帳號'), cloud && h('button', { class: 'btn', onclick: async () => { if (S.status !== 'synced' && !await ask('還有內容沒同步', '建議連上網路，等到顯示「已同步」再登出。', [['y', '仍要登出', 'btn danger']])) return; d.close(); cloud.logout(); } }, '登出'));
  d.addEventListener('close', () => d.remove()); d.addEventListener('click', e => e.target === d && d.close());
  document.body.append(d); d.showModal();
}
async function backup() {
  flush();
  if (cloud) { if (S.status === 'offline') return toast('請先連上網路再匯出，才不會漏掉以前的內容'); await older(ALL); }
  const name = `發文進度備份_${S.today}.json`, data = JSON.stringify({ app: 'post-planner', version: 1, series: S.series, posts: [...S.posts.values()], notes: [...S.notes.values()] }, null, 1);
  if (CLAUDE) {
    if (!saver) return toast('這裡不能下載，請用電腦或手機的瀏覽器打開再匯出');
    return saver.save({ filename: name, data }).then(() => toast('備份已匯出'), e => { if (e?.code !== 'declined') toast(e?.code === 'rate_limited' ? '請等一下再按一次' : '這裡不能下載，請用電腦的瀏覽器打開再匯出'); });
  }
  const f = new File([data], name, { type: 'application/json' });
  if (/iP(hone|ad|od)|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {});
  const u = URL.createObjectURL(f), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
function clean(v) {
  const str = x => typeof x === 'string' ? x : '', keys = CHECKS.map(c => c[0]), sub = a => Array.isArray(a) ? keys.filter(k => a.includes(k)) : [];
  if (!Array.isArray(v?.posts)) throw 0;
  const posts = v.posts.map(p => { if (!/^[\w-]{1,80}$/.test(p.id) || !/^\d{4}-\d\d-\d\d$/.test(p.date) || !D.valid(...D.parts(p.date))) throw 0; return { id: p.id, date: p.date, time: /^\d\d:\d\d$/.test(p.time) ? p.time : '', platform: Object.hasOwn(PLAT, p.platform) ? p.platform : 'G', series: str(p.series), summary: str(p.summary), caption: str(p.caption), notes: str(p.notes), done: sub(p.done), skip: sub(p.skip), createdAt: +p.createdAt || 0, deletedAt: +p.deletedAt || null,
    ...(Array.isArray(p.texts) && p.texts.length && { texts: p.texts.map((b, i) => ({ id: str(b?.id) || 'b' + i, name: str(b?.name), text: str(b?.text) })) }) }; });
  const series = Array.isArray(v.series) ? v.series.filter(s => str(s?.id) && /^#[0-9a-f]{6}$/i.test(s.color)).map(s => ({ id: s.id, name: str(s.name), color: s.color, ...(Array.isArray(s.keys) && { keys: s.keys.map(str).filter(Boolean) }) })) : [];
  const notes = (Array.isArray(v.notes) ? v.notes : []).filter(n => /^[\w-]{1,80}$/.test(n?.id) && str(n.text)).map(n => ({ id: n.id, text: n.text, done: n.done === true, doneAt: +n.doneAt || 0, order: +n.order || 0, createdAt: +n.createdAt || 0, ...(n.date !== undefined && { date: /^\d{4}-\d\d-\d\d$/.test(n.date) && D.valid(...D.parts(n.date)) ? n.date : null }) }));
  return { posts, series, notes };
}
async function bring(v) {
  await older(ALL);
  const extra = v.series.filter(s => !S.series.some(x => x.id === s.id));
  if (extra.length && S.seriesReady) saveSeries([...S.series, ...extra.map(withKeys)]);
  const put = (have, note) => x => have.has(x.id) ? { type: 'patch', note, id: x.id, patch: (({ id, ...r }) => r)(x) } : { type: 'create', note, doc: x };
  built = null; commit([...v.posts.map(put(S.posts, false)), ...(store.notes ? v.notes.map(put(S.notes, true)) : [])], `已匯入 ${v.posts.length} 則${v.notes.length && store.notes ? `、便利貼 ${v.notes.length} 件` : ''}`); render();
}

/* ---------- 拖曳 ---------- */
let drag = null, swallow = false;
function lift(el, x, y) {
  const r = el.getBoundingClientRect(), g = el.cloneNode(true); g.classList.add('ghost'); g.style.width = Math.max(r.width, 84) + 'px'; document.body.append(g);
  drag = { id: el.dataset.id, g, over: null, x, y, navAt: 0, raf: 0 }; document.body.classList.add('dragging'); el.classList.add('lifted'); navigator.vibrate?.(12);
  const tick = () => { if (!drag) return; const v = innerHeight, k = drag.bin ? 0 : drag.y < 90 ? drag.y - 90 : drag.y > v - 140 ? drag.y - v + 140 : 0; if (k) { scrollBy(0, k / 6); aim(); } if (drag.nav && Date.now() - drag.navAt > 650) { drag.navAt = Date.now(); shift(drag.nav); } drag.raf = requestAnimationFrame(tick); };
  carry(x, y); tick();
}
function carry(x, y) { drag.x = x; drag.y = y; drag.g.style.transform = `translate(${x}px,${y}px) translate(-50%,-70%) rotate(-2deg)`; aim(); }
function aim() {
  const at = document.elementFromPoint(drag.x, drag.y), c = at?.closest('.cell')?.dataset.date || null, nav = +at?.closest('[data-nav]')?.dataset.nav || 0;
  if (nav !== drag.nav) { drag.nav = nav; drag.navAt = Date.now(); }
  drag.bin = !!at?.closest('#dropbin'); $('#dropbin').classList.toggle('hit', drag.bin);
  drag.over = c; document.querySelectorAll('.cell').forEach(e => e.classList.toggle('over', e.dataset.date === c));
}
function drop(ok) {
  if (!drag) return; const { id, g, over, raf, bin } = drag; cancelAnimationFrame(raf); g.remove(); drag = null; document.body.classList.remove('dragging');
  $('#dropbin').classList.remove('hit'); renderCal(); if (ok && bin) return remove(id); if (ok && over) moveTo(id, over).then(render);
}
function bindDrag(grid) {
  addEventListener('touchmove', () => {}, { passive: false }); // iOS 需要先有這個，拖曳中才能停住捲動
  grid.addEventListener('touchstart', e => {
    const el = e.target.closest('.chip'); if (!el || e.touches.length > 1 || drag) return;
    const t0 = e.touches[0], x0 = t0.clientX, y0 = t0.clientY, node = e.target;
    const timer = setTimeout(() => lift(el, x0, y0), 380);
    const mv = ev => { const t = ev.touches[0]; if (drag) { ev.preventDefault(); carry(t.clientX, t.clientY); } else if (Math.hypot(t.clientX - x0, t.clientY - y0) > 9) end(); };
    const up = ev => { if (drag) { ev.preventDefault(); drop(ev.type === 'touchend'); } end(); };
    const end = () => { clearTimeout(timer); node.removeEventListener('touchmove', mv); node.removeEventListener('touchend', up); node.removeEventListener('touchcancel', up); };
    node.addEventListener('touchmove', mv, { passive: false }); node.addEventListener('touchend', up, { passive: false }); node.addEventListener('touchcancel', up);
  }, { passive: true });
  grid.addEventListener('pointerdown', e => {
    const el = e.target.closest('.chip'); if (!el || e.pointerType === 'touch' || e.button) return;
    const x0 = e.clientX, y0 = e.clientY;
    const mv = ev => { if (drag) carry(ev.clientX, ev.clientY); else if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) lift(el, ev.clientX, ev.clientY); };
    const up = ev => { if (drag) { swallow = true; setTimeout(() => swallow = false); drop(ev.type === 'pointerup'); } off(); };
    const esc = ev => { if (ev.key === 'Escape' && drag) { drop(false); off(); } };
    const off = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('keydown', esc); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('keydown', esc);
  });
  grid.addEventListener('contextmenu', e => e.target.closest('.chip') && e.preventDefault());
  grid.addEventListener('click', e => { if (swallow) return; const c = e.target.closest('.cell'); if (c) openDay(c.dataset.date, e.target.closest('.chip')?.dataset.id); });
}

/* ---------- 畫面 ---------- */
function shift(n) { S.month = D.addMonths(S.month, n); renderCal(); if (drag) aim(); }
function render() { if (!$('#grid')) return; S.today = D.today(); if (!drag) renderCal(); renderPanel(); drawBin?.(); drawNotes?.(); }
function shell() {
  root.replaceChildren(
    h('div', { id: 'main' },
      h('header', { class: 'top' }, h('h1', { id: 'month' }),
        h('div', { class: 'tools' }, h('button', { class: 'ib', 'data-nav': -1, 'aria-label': '上個月', onclick: () => shift(-1) }, icon('left')), h('button', { class: 'btn', onclick: () => { S.month = D.today().slice(0, 7); renderCal(); } }, '今天'), h('button', { class: 'ib', 'data-nav': 1, 'aria-label': '下個月', onclick: () => shift(1) }, icon('right')),
          h('button', { class: 'ib', id: 'undo', 'aria-label': '復原', onclick: undo }, icon('undo')), h('button', { class: 'ib', 'aria-label': '設定', onclick: settings }, icon('gear')))),
      h('div', { id: 'views', role: 'group', 'aria-label': '要看哪個平台' }), h('p', { id: 'tally', hidden: true }), store.notes && noteBoard(),
      h('div', { class: 'week', 'aria-hidden': 'true' }, D.WEEK.map(w => h('span', {}, w))),
      h('div', { id: 'grid' }), h('footer', {}, h('div', { id: 'legend' }), h('button', { id: 'bin', class: 'btn', onclick: openBin }, icon('bin'), h('span', {})), h('p', { id: 'status', role: 'status' })), quickBar(), h('div', { id: 'dropbin', 'aria-hidden': 'true' }, icon('bin'), '拖到這裡刪除')),
    h('div', { id: 'shade', onclick: closeDay }), h('aside', { id: 'panel', 'aria-label': '當日內容' }));
  bindDrag($('#grid')); if (wide() && !S.day) S.day = S.today; built = null; render();
}
function receive(v) { S.notes = readNotes(v.notes); S.posts = new Map(v.posts.map(p => [p.id, p])); S.series = seriesFrom(v.series); S.seriesReady = v.seriesReady ?? true; S.status = v.status; S.ready = v.ready; render(); }
function login() {
  const msg = h('p', { class: 'err', role: 'alert' }), mail = h('input', { id: 'l-mail', type: 'email', autocomplete: 'username', required: true }), pw = h('input', { id: 'l-pw', type: 'password', autocomplete: 'current-password', required: true });
  const go = h('button', { class: 'btn main' }, '登入');
  const why = e => ({ 'auth/network-request-failed': '連不上網路。第一次登入需要網路。', 'auth/too-many-requests': '試太多次了，請過幾分鐘再登入。', 'auth/invalid-email': '電子郵件格式不對。' }[e.code] || '電子郵件或密碼不對。');
  root.replaceChildren(h('form', { class: 'login', onsubmit: async e => { e.preventDefault(); go.disabled = true; msg.textContent = ''; try { await cloud.login(mail.value.trim(), pw.value); } catch (x) { msg.textContent = why(x); go.disabled = false; } } },
    h('h1', {}, '發文進度表'), h('div', { class: 'f' }, h('label', { for: 'l-mail' }, '電子郵件'), mail), h('div', { class: 'f' }, h('label', { for: 'l-pw' }, '密碼'), pw), msg, go,
    h('button', { type: 'button', class: 'link', onclick: async () => { if (!mail.value) { msg.textContent = '先填電子郵件，再按「忘記密碼」。'; return; } try { await cloud.reset(mail.value.trim()); toast('重設密碼的信已寄出'); } catch (x) { msg.textContent = x.code === 'auth/user-not-found' ? '找不到這個電子郵件。' : why(x); } } }, '忘記密碼')));
}

document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.day && !drag && !document.querySelector('dialog[open]') && !wide()) closeDay(); });
for (const ev of ['pagehide', 'blur']) addEventListener(ev, flush);
document.addEventListener('visibilitychange', () => { flush(); if (!document.hidden && !pending.size) render(); });
navigator.storage?.persist?.().catch(() => {});

const EMU = typeof __EMU__ !== 'undefined' && __EMU__;
if ('serviceWorker' in navigator && !CLAUDE) navigator.serviceWorker.register('sw.js').catch(() => {});
let asked = false;
function offerMove(v) { // 開始同步前存在這台裝置的內容
  const old = readLocal(); if (asked || !(old.posts.length || old.series || old.notes?.length)) return; asked = true;
  const move = async () => { const c = clean({ posts: old.posts, series: old.series || [], notes: old.notes }); if (!v.series && c.series.length) { S.series = c.series.map(withKeys); store.setSeries(S.series); } if (c.posts.length || c.notes.length) await bring(c); clearLocal(); };
  if (!old.posts.length) return move();
  ask('把這台裝置的內容搬到雲端？', `這台裝置原本存了 ${old.posts.length} 則。搬過去之後，手機和電腦都看得到。`, [['y', '搬到雲端', 'btn main']]).then(a => a && move());
}
async function startClaude() {
  dropSamples(); root.replaceChildren(h('p', { class: 'wait', role: 'status' }, '正在載入發文進度…'));
  const slow = setTimeout(() => { const w = $('.wait'); if (w) w.textContent = '還在連線，請確認網路。連上後會自動顯示。'; }, 10000);
  self.claude?.use?.('downloads').then(d => saver = d, () => {});
  const db = await Promise.resolve(self.claude?.use?.('db')).catch(() => null);
  if (!db) { clearTimeout(slow); store = localStore(); shell(); store.start(receive); if (self.claude) toast('這次連不到雲端，內容先存在這台裝置'); return; }
  store = claudeStore(db); let open = false;
  store.start(v => {
    if (!v.ready) return; if (!open) { open = true; clearTimeout(slow); S.series = seriesFrom(v.series); S.posts = new Map(v.posts.map(p => [p.id, p])); shell(); }
    receive(v); if (v.sure) offerMove(v);
  }, e => toast(e?.code === 'quota_exceeded' ? '雲端空間滿了，請匯出備份後清空「刪除的貼文」' : /revoked|not_granted|capability/.test(e?.code) ? '連線中斷，請重新整理頁面' : '暫時存不到雲端，會自動再試'));
}
const config = EMU ? { apiKey: 'demo', projectId: 'demo-planner', appId: 'x' } : firebaseConfig;
if (CLAUDE) startClaude();
else if (config) {
  cloud = store = await cloudStore(config, EMU);
  cloud.onUser(u => {
    S.undo = []; S.day = S.post = null; S.posts = new Map(); S.notes = new Map(); S.status = '';
    if (!u) { cloud.stop(); return login(); }
    shell();
    cloud.start(v => { receive(v); if (v.status === 'synced') offerMove(v); },
      e => toast(e.code === 'permission-denied' ? '資料庫拒絕存取，請檢查安全性規則裡的 UID' : '同步失敗：' + (e.code || e.message)));
  });
} else { store = localStore(); shell(); store.start(receive); }
