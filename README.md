# tdd-dojo：Vibe Coding 道場

練的是 vibe coding 的整套**思考**，不是寫程式：

> 需求探索 → 使用者流程 → 線框圖 →（轉換點）驗收條件 → 資料結構＋API＋商業邏輯（TDD）→ 前端畫面 → 視覺美化

每一步要決定什麼、交給 AI 什麼、怎麼檢查 AI 的成果。作答時畫面上方的流程圖標出「你在這裡」。
真正寫程式的專案在 CLI（Claude Code）做。

網站顯示的名稱是「Vibe Coding 道場」；repo、Railway 專案、網址沿用 `tdd-dojo`，不改。

## 文件

| 文件 | 內容 |
|---|---|
| [docs/00_總覽.md](docs/00_總覽.md) | 目標、已確定的決定、技術選擇、費用、開發階段 |
| [docs/01_題目格式.md](docs/01_題目格式.md) | 題目 YAML 的格式、每種步驟怎麼作答與判分 |
| [docs/02_畫面流程.md](docs/02_畫面流程.md) | 每個頁面的內容與流程 |
| [docs/03_資料表.md](docs/03_資料表.md) | Postgres 資料表與存取規則 |
| [docs/04_管理與維護.md](docs/04_管理與維護.md) | **給管理員**：開通帳號、費用、請 AI 改題目、常見狀況 |
| [content/guide.md](content/guide.md) | 給使用者的使用說明與常見問題（網站的「說明」頁 `#/help`，登入前也看得到）|
| [content/about.md](content/about.md) | 關於這個作品（網站的「關於」頁 `#/about`，登入前也看得到，給面試官看）|
| [content/ux-intro.md](content/ux-intro.md) | 「先看全貌」「從畫面到測試」單元的開場說明（UX、UI、程式三層，畫面狀態變測試）|
| [content/tdd-intro.md](content/tdd-intro.md) | 什麼是 TDD（顯示在每題的開始頁）|
| [content/exercises/](content/exercises/) | 題目（目前 15 題：先看全貌 1 題、TDD 基礎 9 題、從畫面到測試 5 題）|

## 狀態

- 階段 1（題目引擎）完成：讀題、格式驗證、判分、送到瀏覽器前拿掉答案（`src/engine/`）
- 階段 2（單機版網站）完成：題目列表、逐步作答、回顧頁
- 階段 3（登入＋資料庫）完成：Google 登入（Firebase Auth）、白名單、作答存 Postgres、交卷後看別人的答案
- 階段 4（部署＋管理頁）完成：Railway（App Sleeping）、管理頁（`#/admin`）可以開通／移除白名單、看大家的進度
- 階段 5（擴充）進行中：網站改名「Vibe Coding 道場」；目前 15 題，分「先看全貌」「TDD 基礎」「從畫面到測試」三個單元，
  每一步上方有開發流程圖（7 個階段，`src/engine/stages.ts`）；說明頁（`#/help`）、
  作品介紹（`#/about`）、資料備份（管理頁下載＋每週自動備份）、訪客試用（`ALLOW_GUESTS`＋Firebase 匿名登入）

網址：https://web-production-7cbd4f8a.up.railway.app

## 指令

需要一個本機 Postgres。開發模式（`src/server/dev.ts`）不用 Firebase，在登入頁輸入任何 Email 就能登入
（預設管理員 `admin@example.com`）；正式環境（`src/server/main.ts`）只接受 Firebase 登入，缺少變數就不啟動。

```bash
npm install
DATABASE_URL="postgres://postgres@localhost:5432/tdd_dojo_dev?sslmode=disable" npm run db:up   # 建立／更新資料表
npm run dev            # 本機開發：http://localhost:5173（API 在 8787）
export TEST_DATABASE_URL="postgres://postgres@localhost:5432/postgres?sslmode=disable"
npm test               # 單元測試（每個測試檔自己開一個暫時的資料庫）
npm run e2e            # 瀏覽器端到端測試（需要 Playwright）
npm run check:content  # 檢查題目格式
npm run check          # 型別檢查＋測試＋題目檢查（CI 也跑這個）
```

備份與還原見 `docs/04_管理與維護.md` 第七節（`npm run db:restore -- <備份檔>`）。

正式環境需要的變數見 `.env.example`；`npm start` 會先用 dbmate 套用 migration 再啟動。
