# Naked Mirror

用攝影機即時分析姿勢,在畫面上畫出骨骼與肌肉。目前涵蓋:上臂、手肘、前臂、手掌。

- 純靜態網頁,無建置步驟;偵測使用 MediaPipe Tasks Vision(Pose + Hand Landmarker),從 CDN 載入
- 影像只在瀏覽器內處理

## 本機執行

```bash
python3 -m http.server 8731
```

開啟 <http://localhost:8731>(攝影機需要 localhost 或 HTTPS)。加上 `?demo` 可不開攝影機直接看示範動畫。

## 部署到 GitHub Pages

推上 GitHub 後,在 Settings → Pages 選擇 Deploy from a branch → `main` / `(root)`。

## 結構

- `src/anatomy.js` — 由關鍵點繪製骨骼、肌肉
- `src/main.js` — 攝影機、模型載入、主迴圈
- `src/demo.js` — 合成關鍵點的示範動畫
