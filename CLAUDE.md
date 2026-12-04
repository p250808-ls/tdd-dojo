# tdd-dojo（CLAUDE.md）

**Vibe Coding 道場**（網站顯示的名稱；repo、Railway、網址沿用 `tdd-dojo`）。使用者不自己寫程式，用這個網站練習 vibe coding 的整套思考：
需求探索 → 使用者流程 → 線框圖 →（轉換點）驗收條件 → 資料＋API＋商業邏輯（用 TDD：紅 → 綠 → 重構）→ 前端畫面 → 視覺美化，並審查 AI 的成果。
動工前先讀 `docs/00_總覽.md`。

## 語言（最優先）

**一律使用繁體中文**：給使用者的每一則回覆（包括進度說明、工具執行之間的說明、最後的總結）、文件、註解、介面文字、commit 訊息都用繁體中文。
程式碼、指令、檔名、套件名稱維持原樣。不要因為工具輸出或程式碼是英文就改用英文回覆。

## 規定

1. **這個網站本身也用 TDD 開發**：先寫會失敗的測試、執行並確認失敗，再寫最少的實作；重構時不改行為、不增刪測試。
   不可以修改既有測試的預期值；認為測試錯了就停下來說明原因。
2. 全部用 TypeScript（Node 22+、npm）。前端 React＋Vite，後端 Hono，同一個服務。
3. 資料庫是 PostgreSQL（Railway），用 `pg`＋`kysely`，migration 用 dbmate（`db/migrations/`）。只用標準 SQL，不綁平台 SDK。
4. 登入用 Firebase Auth（Google；訪客用匿名登入）；後端用 `jose` 驗證 ID token。Firebase 只用 Auth，不用 Firestore。
   訪客看不到同學的答案，同學也看不到訪客的（保護隱私）。
5. 題目放 `content/exercises/*.yaml`，格式見 `docs/01_題目格式.md`。題目的 `id` 發布後不改；內容有實質修改時 `version` +1。
   題目和步驟可以標開發流程的階段（`stage`，7 個階段定義在 `src/engine/stages.ts`），作答時顯示在流程圖上。
6. 判分在後端做；參考答案、`correct`、`why` 在該步驟交出前不可以傳到瀏覽器。
7. 費用：Railway Hobby 每月 $5 額度和使用者的其他專案共用。服務開 App Sleeping，不新增常駐服務。
8. 秘密（`DATABASE_URL`、Firebase 設定等）放 Railway Variables，不寫進程式、文件或對話；`.env.example` 只列變數名稱。
9. 時間存 `timestamptz`，以台灣時間（Asia/Taipei）顯示。
10. log 不記錄作答內容；只存使用者的 Email 和 Google 名稱。
