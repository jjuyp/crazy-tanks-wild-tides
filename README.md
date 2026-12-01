# Crazy Tanks — Wild Tides

即時 3D 坦克戰鬥。駕駛 ONYX 邊走邊射，和 AI 進行混戰、分隊對戰或單兵迎戰。探索島嶼並收集現金與補給。

## 遊玩

開啟 [GitHub Pages 遊戲](https://jjuyp.github.io/crazy-tanks-wild-tides/) 即可遊玩，也可以下載 Crazy-Tanks.html 後用 Chrome 離線開啟。

桌機使用 WASD 移動，滑鼠瞄準，按住左鍵或空白鍵射擊。V 切換俯視、第三人稱與第一人稱，Q/E 換彈，H 使用急救包，Esc 暫停。第三人稱可移動滑鼠或按住右鍵拖曳來轉動視角。手機點 HUD 的視角按鈕切換到第三人稱後，可一邊推左搖桿移動，一邊拖曳戰場畫面瞄準。使用右搖桿開火。

主選單與暫停選單的戰地指南收錄 7 類拾取物和 15 種彈藥。各類道具有不同的立體形狀與拾取特效，雷擊、冰晶、空間裂隙等彈藥也有不同的命中效果。

簡單 4 輛 AI、普通 7 輛、困難 10 輛。自由關卡可設 1–18 輛 AI。無限巡遊沒有時間限制，敵車和補給會持續出現，回基地可結算金幣。普通砲彈無限，14 種特殊彈藥消耗庫存。回車庫後可用金幣升級四種永久能力、購買彈藥或急救包。進度儲存在同一瀏覽器和網址來源。

## 開發與驗證

Node.js 22.12+。依序執行：

    npm ci
    npm run dev
    npm test
    npm run build
    node scripts/export-html.mjs

dist 可部署至靜態主機。離線檔內嵌資源，GitHub Pages 使用 docs/index.html。可用 `node --test tests/realtime-modes.test.js` 驗證混戰、分隊與巡遊。

realtime-world.js 執行 60 Hz 固定步長的純模擬。遊戲讀取移動、瞄準和開火指令，再將事件交給介面、音效和 Three.js 特效。關卡和物品參數集中在 realtime-data.js。固定種子和輸入可以重播戰鬥，日後可將相同指令交由網路傳輸。多人同步、網路房間和權威伺服器尚未實作。
