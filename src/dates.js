// 日期一律用 'YYYY-MM-DD' 字串，避免時區問題
const p2 = n => String(n).padStart(2, '0');
export const make = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;
export const parts = s => s.split('-').map(Number);
export const valid = (y, m, d) => {
  if (y < 2000 || y > 2100) return false;
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
};
export const today = (now = new Date()) => make(now.getFullYear(), now.getMonth() + 1, now.getDate());
export const addDays = (s, n) => { const [y, m, d] = parts(s); return today(new Date(y, m - 1, d + n)); };
export const diffDays = (a, b) => { const u = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d); }; return (u(a) - u(b)) / 864e5; };
// 0 = 星期一 … 6 = 星期日
export const weekday = s => { const [y, m, d] = parts(s); return (new Date(y, m - 1, d).getDay() + 6) % 7; };
export const WEEK = ['一', '二', '三', '四', '五', '六', '日'];
export const slash = s => parts(s).join('/');
export const short = s => { const [, m, d] = parts(s); return `${m}/${d}（${WEEK[weekday(s)]}）`; };
export const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = new Date(y, m - 1 + n, 1); return `${t.getFullYear()}-${p2(t.getMonth() + 1)}`; };
export function monthDays(ym) {
  const first = ym + '-01', start = addDays(first, -weekday(first));
  const last = addDays(addMonths(ym, 1) + '-01', -1);
  const n = Math.ceil((diffDays(last, start) + 1) / 7) * 7;
  return Array.from({ length: n }, (_, i) => addDays(start, i));
}
// 1/1、0101、1月1日、1、2027/1/1、20270101 → 完整日期；沒寫年份就取今天起最近的一次
export function parseDate(text, base = today()) {
  const t = String(text).normalize('NFKC').trim().replace(/[年月.\-\s]+/g, '/').replace(/[日號]/g, '').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
  const [by, bm, bd] = parts(base);
  let y, m, d, k;
  if ((k = t.match(/^(\d{4}|\d{2})\/(\d{1,2})\/(\d{1,2})$/))) { y = +k[1]; if (y < 100) y += 2000; m = +k[2]; d = +k[3]; }
  else if ((k = t.match(/^(\d{4})(\d{2})(\d{2})$/))) { y = +k[1]; m = +k[2]; d = +k[3]; }
  else if ((k = t.match(/^(\d{1,2})\/(\d{1,2})$/)) || (k = t.match(/^(\d{1,2})(\d{2})$/))) { m = +k[1]; d = +k[2]; }
  else if ((k = t.match(/^(\d{1,2})$/))) { d = +k[1]; }
  else return null;
  if (y) return valid(y, m, d) ? make(y, m, d) : null;
  if (m) {
    for (let i = 0; i <= 8; i++) if (valid(by + i, m, d) && make(by + i, m, d) >= base) return make(by + i, m, d);
    return null;
  }
  for (let i = d >= bd ? 0 : 1; i <= 12; i++) {
    const [yy, mm] = addMonths(`${by}-${p2(bm)}`, i).split('-').map(Number);
    if (valid(yy, mm, d)) return make(yy, mm, d);
  }
  return null;
}
