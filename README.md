# Crazy Tanks — Wild Tides

即時 3D 單人坦克戰鬥。駕駛 ONYX 邊走邊射，清除地圖中的 AI 坦克，拾取現金與戰地補給。

## 遊玩

用 Chrome 開啟 Crazy-Tanks.html 即可離線遊玩。桌機 WASD 或方向鍵移動，滑鼠瞄準，按住左鍵或空白鍵持續射擊。Q/E 輪流選擇有庫存的武器，H 使用急救包，Esc 暫停。手機左搖桿移動，右搖桿瞄準並開火。點擊目前武器可打開完整彈藥表。

簡單 4 輛 AI、普通 7 輛、困難 10 輛。自由關卡可設 1–18 輛 AI。普通砲彈無限，14 種特殊彈藥消耗庫存。戰地拾取可帶來護盾、附加裝甲、引擎增壓、火力、維修、金錢或特殊彈。回車庫後可花費現金升級四種永久能力、購買彈藥或急救包。進度儲存在同一瀏覽器和網址來源。

## 開發與驗證

Node.js 22.12+。依序執行：

    npm ci
    npm run dev
    npm test
    npm run build
    node scripts/export-html.mjs

dist 可部署至靜態主機。離線檔內嵌資源，不依賴伺服器。瀏覽器 QA 的本機路徑與原始報告放在 artifacts/review。使用已安裝的 Playwright 執行其中的測試，可用 PLAYWRIGHT_PATH 指定安裝位置。

realtime-world.js 執行 60 Hz 固定步長的純模擬。遊戲讀取移動、瞄準和開火指令，再將事件交給介面、音效和 Three.js 特效。關卡和物品參數集中在 realtime-data.js。固定種子和輸入可以重播戰鬥，日後可將相同指令交由網路傳輸。多人同步、網路房間和權威伺服器尚未實作。
