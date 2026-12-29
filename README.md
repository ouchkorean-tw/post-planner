# 發文進度表

以月曆排定 IG Reels、輪播／貼文、限動、Threads 和 YouTube 的工具。資料存在 Firebase，需要登入才看得到，這裡只有網頁程式。

- `docs/`：網站本體，由 GitHub Pages 發佈。不要直接改，改 `src/`、`static/` 後執行 `npm run build`。
- `src/config.js`：Firebase 網頁設定（可以公開）。
- `firestore.rules`：資料庫規則範本。實際使用的版本在 Firebase 主控台，要填自己的 UID。

```bash
npm install
```

```bash
npm test
```

```bash
npm run build
```
