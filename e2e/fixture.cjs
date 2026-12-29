module.exports = function demoData(base) {
  const p2=n=>String(n).padStart(2,"0"),addDays=(b,n)=>{const x=base?new Date(base):new Date();x.setDate(x.getDate()+n);return x.getFullYear()+"-"+p2(x.getMonth()+1)+"-"+p2(x.getDate())},t=0, all = ['made', 'rec', 'dl', 'cover', 'sched'];
  const p = (id, off, time, platform, series, summary, done, skip, caption = '', notes = '') => ({ id: 't-' + id, date: addDays(t, off), time, platform, series, summary, done, skip, caption, notes, createdAt: id });
  return { series: null, posts: [
    p(1, -3, '20:00', 'R', 'blue', '數字單字', all, []),
    p(2, -1, '20:00', 'G', 'red', '機場入境', all, []),
    p(3, 0, '12:00', 'S', 'gray', '數字小測驗', ['made', 'dl', 'sched'], ['rec', 'cover']),
    p(4, 1, '20:00', 'R', 'blue', '自我介紹', ['made', 'rec'], [], '第一次見面，韓文怎麼說？\n\n만나서 반가워요!\n很高興認識你！\n\n留言告訴我，你最想用韓文說哪一句？', '封面要換成 4:5'),
    p(5, 1, '21:30', 'T', 'purple', '韓劇台詞', ['made'], ['rec', 'dl', 'cover'], '看劇一直聽到「대박」，\n其實開心和傻眼都能用。'),
    p(6, 4, '20:00', 'G', 'red', '咖啡廳點餐', ['made'], []),
    p(7, 6, '12:00', 'S', 'gray', '點餐小測驗', [], ['rec', 'cover']),
    p(8, 8, '20:00', 'R', 'purple', '流行語 3 個', [], []),
    p(9, 11, '20:00', 'R', 'blue', '家人稱呼', [], []),
  ] };
}
