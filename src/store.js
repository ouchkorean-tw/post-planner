import { addMonths, today } from './dates.js';
// 便利貼的 op 多帶 note:true，存在另一個清單。
// ops: {type:'create',doc} | {type:'patch',id,patch} | {type:'remove',id}，一次 commit 全部成功或全部不成功
export const KEY = 'ouch-post-planner-v1';

export function readLocal() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && Array.isArray(v.posts)) return v; } catch {}
  return { posts: [], series: null };
}
export function clearLocal() { try { localStorage.removeItem(KEY); } catch {} }

function apply(map, ops, note = false) {
  for (const o of ops) {
    if (!!o.note !== note) continue;
    if (o.type === 'create') map.set(o.doc.id, o.doc);
    else if (o.type === 'remove') map.delete(o.id);
    else if (map.has(o.id)) map.set(o.id, { ...map.get(o.id), ...o.patch });
  }
  return map;
}

export function localStore() {
  let data = readLocal(), cb = () => {};
  const save = () => { let ok = true; try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { ok = false; } emit(ok); };
  const emit = (ok = true) => cb({ posts: data.posts, notes: data.notes || [], series: data.series, status: ok ? 'local' : 'memory', ready: true });
  return {
    notes: true,
    start(fn) { cb = fn; emit(); addEventListener('storage', e => { if (e.key === KEY) { data = readLocal(); emit(); } }); },
    commit(ops) {
      data = { ...data, posts: [...apply(new Map(data.posts.map(p => [p.id, p])), ops).values()], notes: [...apply(new Map((data.notes || []).map(n => [n.id, n])), ops, true).values()] }; save();
    },
    setSeries(series) { data = { ...data, series }; save(); },
  };
}

export async function cloudStore(config, emulator) {
  const [{ initializeApp }, A, F] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
  const app = initializeApp(config), auth = A.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  if (emulator) { A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  let uid = null, stops = [], fail = () => {}, emit = () => {};
  // 還沒確認寫入的修改。Firestore 的快照會晚一點才到，先疊上去，緊接著的修改才不會拿到舊資料
  const waiting = new Set();
  const col = () => F.collection(db, 'users', uid, 'posts');
  const noteCol = () => F.collection(db, 'users', uid, 'notes');
  const setRef = () => F.doc(db, 'users', uid, 'meta', 'settings');
  const caught = p => p.catch(e => { console.error(e); fail(e); });
  return {
    notes: true,
    onUser: fn => A.onAuthStateChanged(auth, u => { uid = u?.uid ?? null; fn(u); }),
    login: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    reset: e => A.sendPasswordResetEmail(auth, e),
    logout() { this.stop(); return A.signOut(auth); },
    stop() { stops.forEach(f => f()); stops = []; },
    start(fn, onFail) {
      this.stop(); fail = onFail; waiting.clear();
      const s = { posts: [], notes: [], series: null, ready: false, seriesReady: false };
      const meta = {}, sets = {}; let notes = [];
      emit = () => {
        const map = new Map(Object.values(sets).flat().map(p => [p.id, p])); for (const w of waiting) apply(map, w);
        s.posts = [...map.values()];
        const nm = new Map(notes.map(n => [n.id, n])); for (const w of waiting) apply(nm, w, true);
        s.notes = [...nm.values()];
        const m = Object.values(meta);
        s.status = m.some(x => x.fromCache) ? 'offline' : waiting.size || m.some(x => x.hasPendingWrites) ? 'saving' : 'synced';
        fn({ ...s });
      };
      const o = { includeMetadataChanges: true };
      // 平常只讀上個月以後的貼文，翻到更早的月份才往前讀，免得累積幾年後每次開啟都讀全部
      const read = (key, ...cond) => new Promise(done => stops.push(F.onSnapshot(F.query(col(), ...cond), o, q => { sets[key] = q.docs.map(d => ({ ...d.data(), id: d.id })); if (key === 'recent') s.ready = true; meta[key] = q.metadata; emit(); done(); }, e => { onFail(e); done(); })));
      let from = addMonths(today().slice(0, 7), -1), chain = Promise.resolve();
      stops = [];
      read('recent', F.where('date', '>=', from + '-01'));
      read('deleted', F.where('deletedAt', '>', 0));
      this.ensure = ym => {
        if (ym >= from) return chain;
        const to = from; from = ym === '0000-00' ? ym : addMonths(ym, -2);
        const more = read(from, F.where('date', '>=', from), F.where('date', '<', to + '-01'));
        return chain = Promise.all([chain, more]);
      };
      stops.push(
        F.onSnapshot(noteCol(), o, q => { notes = q.docs.map(d => ({ ...d.data(), id: d.id })); meta.n = q.metadata; emit(); }, onFail),
        F.onSnapshot(setRef(), o, d => { s.series = d.exists() ? d.data().series : null; s.seriesReady = d.exists() || !d.metadata.fromCache; meta.s = d.metadata; emit(); }, onFail),
      );
    },
    commit(ops) {
      for (let i = 0; i < ops.length; i += 400) {
        const b = F.writeBatch(db), part = ops.slice(i, i + 400);
        for (const o of part) {
          const ref = F.doc(o.note ? noteCol() : col(), o.type === 'create' ? o.doc.id : o.id);
          if (o.type === 'create') b.set(ref, o.doc); else if (o.type === 'remove') b.delete(ref); else b.update(ref, o.patch);
        }
        waiting.add(part);
        caught(b.commit()).finally(() => { if (waiting.delete(part)) emit(); });
      }
      emit();
    },
    setSeries(series) { caught(F.setDoc(setRef(), { series })); },
  };
}

// Claude artifact 內建的資料庫。寫入先放進待送清單（同時存在這台裝置），一則一則送，斷線或關掉頁面也不會漏。
const OUT = KEY + '-outbox';
export function claudeStore(db) {
  let q = new Map(), base = new Map(), series = null, metaP = null, metaS = null, tries = 0, dead = false, cb = () => {}, fail = () => {};
  try { q = new Map(JSON.parse(localStorage.getItem(OUT)) || []); } catch {}
  const busy = new Set();
  // 送出前的樣子：{set: 整份} | {patch: 部分欄位} | {del: true}
  const join = (a, b) => b.patch && a ? (a.set ? { set: { ...a.set, ...b.patch } } : a.patch ? { patch: { ...a.patch, ...b.patch } } : a) : b;
  const flying = new Map();
  const emit = () => {
    const m = new Map(base);
    for (const src of [flying, q]) for (const [path, w] of src) {
      if (!path.startsWith('posts/')) continue; const id = path.slice(6);
      if (w.del) m.delete(id); else if (w.set) m.set(id, w.set); else if (m.has(id)) m.set(id, { ...m.get(id), ...w.patch });
    }
    const own = q.get('settings/main') || flying.get('settings/main');
    cb({ posts: [...m].map(([id, d]) => ({ ...d, id })), series: own?.set?.series || series, ready: !!metaP, seriesReady: !!own || series != null || metaS?.fromCache === false, sure: metaP?.fromCache === false && metaS?.fromCache === false,
      status: dead ? 'stuck' : tries || !metaP || metaP.fromCache ? 'offline' : q.size || busy.size ? 'saving' : 'synced' });
  };
  const send = (path, w) => { q.set(path, join(q.get(path), w)); };
  async function pump() {
    if (dead) return;
    for (const [path, w] of q) {
      if (busy.size >= 4) return; if (busy.has(path)) continue;
      busy.add(path); q.delete(path); flying.set(path, w);
      const ref = db.doc(path);
      (w.del ? ref.delete() : w.set ? ref.set(w.set) : ref.update(w.patch)).then(() => { tries = 0; }, e => {
        if (e?.code === 'invalid_argument' || e?.code === 'transform_error') { if (!w.patch) fail(e); return; } // 改到已被永久刪除的貼文，略過
        const later = q.get(path); q.set(path, later ? join(w, later) : w); tries++;
        if (/revoked|not_granted|capability/.test(e?.code)) dead = true;
        if (tries === 1 || dead) fail(e);
      }).finally(() => { busy.delete(path); flying.delete(path); keep(); emit(); tries ? retry() : pump(); });
    }
  }
  let timer; const retry = () => { clearTimeout(timer); if (!dead) timer = setTimeout(pump, Math.min(30000, 800 * 2 ** tries) * (1 + Math.random() * .3)); };
  const listen = (ref, next) => ref.onSnapshot(next, e => {
    if (e?.code === 'unavailable') return setTimeout(() => listen(ref, next), 5000);
    dead = true; fail(e); emit();
  });
  return {
    start(fn, onFail) {
      cb = fn; fail = onFail;
      listen(db.collection('posts'), s => { base = new Map(s.docs.map(d => [d.id, d.data()])); metaP = s.metadata; emit(); });
      listen(db.doc('settings/main'), s => { series = s.exists ? s.data().series : null; metaS = s.metadata; emit(); });
      addEventListener('online', () => { tries = 0; pump(); });
      pump();
    },
    commit(ops) {
      for (const o of ops) {
        if (o.type === 'create') { const { id, ...d } = o.doc; send('posts/' + id, { set: d }); }
        else if (o.type === 'remove') send('posts/' + o.id, { del: true });
        else send('posts/' + o.id, { patch: o.patch });
      }
      emit(); pump(); keep();
    },
    setSeries(v) { send('settings/main', { set: { series: v } }); emit(); pump(); keep(); },
  };
  function keep() { const m = new Map(flying); for (const [k, w] of q) m.set(k, m.has(k) ? join(m.get(k), w) : w); try { m.size ? localStorage.setItem(OUT, JSON.stringify([...m])) : localStorage.removeItem(OUT); } catch {} }
}
