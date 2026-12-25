// 舊試用版放過範例內容。清掉沒改過的範例，自己寫的或改過文字的都保留。
import { KEY, readLocal } from './store.js';
const OLD = { 'demo-1': '數字單字', 'demo-2': '機場入境', 'demo-3': '數字小測驗', 'demo-4': '自我介紹', 'demo-5': '韓劇台詞', 'demo-6': '咖啡廳點餐', 'demo-7': '點餐小測驗', 'demo-8': '流行語 3 個', 'demo-9': '家人稱呼' };
const CAP = { 'demo-4': '第一次見面，韓文怎麼說？\n\n만나서 반가워요!\n很高興認識你！\n\n留言告訴我，你最想用韓文說哪一句？', 'demo-5': '看劇一直聽到「대박」，\n其實開心和傻眼都能用。' };
export function dropSamples() {
  const v = readLocal(), posts = v.posts.filter(p => !(OLD[p.id] && p.summary === OLD[p.id] && (p.caption || '') === (CAP[p.id] || '')));
  if (posts.length !== v.posts.length) try { localStorage.setItem(KEY, JSON.stringify({ ...v, posts })); } catch {}
}
