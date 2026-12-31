# 行前總覽 UI 預覽

「京都春日之旅」是兩版與現行版共用的範例旅程。原型使用本機應用程式、既有側欄和頁首工具。變更透過 Playwright 套在瀏覽器裡，預算、住宿、待辦與行李使用範例資料。地圖沿用專案的京都示意底圖。兩版固定用相同點位，便於比較版面。

| 視窗 | 現行版 | A 橫向 | B 縱向 |
| --- | --- | --- | --- |
| 1920 × 1080 | [截圖](overview-1920-current.png) | [截圖](overview-1920-wide.png) | [截圖](overview-1920-tall.png) |
| 1366 × 768 | [截圖](overview-1366-current.png) | [截圖](overview-1366-wide.png) | [截圖](overview-1366-tall.png) |

兩版在兩個視窗尺寸下皆無垂直捲動，六個日期標籤未重疊或裁切。現行版在 1366 × 768 的工作區有 5 px 捲動空間。[量測結果](overview-checks.json)

## 本機開啟

從專案根目錄執行。若電腦尚未準備這個專案，可先執行 `npm ci` 與 `npx playwright install chromium`。Windows PowerShell 可使用 `npm.cmd` 和 `npx.cmd`。

Windows PowerShell 啟動本機應用程式：

```powershell
$env:VITE_MAP_PROVIDER = 'static'
npm.cmd run dev -- --port 5191 --strictPort
```

macOS 或 Linux：

```sh
VITE_MAP_PROVIDER=static npm run dev -- --port 5191 --strictPort
```

另開終端機，選擇一個版型和視窗寬度。關閉 Chromium 視窗即可結束。

```sh
node docs/design-previews/2026-12-31-overview/render-overview-options.mjs wide 1920
node docs/design-previews/2026-12-31-overview/render-overview-options.mjs tall 1366
node docs/design-previews/2026-12-31-overview/render-overview-options.mjs current 1366
```

省略參數會重新擷取六張圖，並將量測結果寫到同一資料夾。需要使用其他連接埠時可設定 `OVERVIEW_PREVIEW_URL`。

可調整 [預覽樣式](overview-options.css) 和 [瀏覽器注入腳本](render-overview-options.mjs)。等版面確認後，再接入正式元件與資料。

封面攝影由 Cristina Aragon 提供。[Unsplash 原圖](https://unsplash.com/photos/yuno4WWSJ58)
