// node build.mjs            → docs/（正式版）
// node build.mjs claude DIR → 單一檔案，放在 Claude artifact，資料存在 artifact 的資料庫
// node build.mjs emu DIR    → 測試用，連本機的 Firebase 模擬器
import { build } from 'esbuild'; import fs from 'node:fs'; import crypto from 'node:crypto';
const [mode = 'prod', out = 'docs'] = process.argv.slice(2);
const js = (await build({ entryPoints: ['src/app.js'], bundle: true, write: false, format: 'esm', minify: mode !== 'claude', target: 'es2022', charset: 'utf8', external: mode === 'claude' ? ['firebase/*'] : [], define: { __CLAUDE__: String(mode === 'claude'), __EMU__: String(mode === 'emu') } })).outputFiles[0].text;
fs.mkdirSync(out, { recursive: true });
let html = fs.readFileSync('static/index.html', 'utf8'); const css = fs.readFileSync('static/app.css', 'utf8');
if (mode === 'claude') {
  html = html.replace(/<link rel="(manifest|icon|apple-touch-icon)".*\n/g, '').replace('<link rel="stylesheet" href="app.css">', () => `<style>\n${css}</style>`).replace('<script type="module" src="app.js"></script>', () => `<script type="module">\n${js.replaceAll('</script', '<\\/script')}</script>`);
  fs.writeFileSync(`${out}/index.html`, html);
} else {
  const files = ['index.html', 'app.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
  for (const f of files) fs.copyFileSync('static/' + f, `${out}/${f}`);
  fs.writeFileSync(`${out}/app.js`, js); fs.writeFileSync(`${out}/.nojekyll`, '');
  const hash = crypto.createHash('sha256'); for (const f of [...files, 'app.js']) hash.update(fs.readFileSync(`${out}/${f}`));
  fs.writeFileSync(`${out}/sw.js`, fs.readFileSync('static/sw.js', 'utf8').replace('__BUILD__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...files.slice(1), 'app.js'])));
}
