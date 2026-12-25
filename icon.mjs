import { createRequire } from 'node:module'; const { chromium } = createRequire('/')('playwright');
const b = await chromium.launch(), p = await b.newPage();
for (const s of [180, 192, 512]) { await p.setViewportSize({ width: s, height: s });
 const c = ['#C5D5EF', '#E9BBC5', '#D2C4E9', '#FFC642'], r = (x, y, f) => `<rect x="${x}" y="${y}" width="17" height="14" rx="3.5" fill="${f}"/>`;
 await p.setContent(`<style>body{margin:0}svg{display:block}</style><svg width="${s}" height="${s}" viewBox="0 0 100 100"><rect width="100" height="100" fill="#FFF1BF"/><rect x="18" y="20" width="64" height="62" rx="10" fill="#fff"/><path d="M18 36V30a10 10 0 0110-10h44a10 10 0 0110 10v6z" fill="#2E2A3B"/>${r(23,42,c[0])}${r(41.5,42,'#F0EDF5')}${r(60,42,c[1])}${r(23,61,'#F0EDF5')}${r(41.5,61,c[2])}${r(60,61,c[3])}</svg>`);
 await p.screenshot({ path: `static/icon-${s}.png` }); } await b.close();
