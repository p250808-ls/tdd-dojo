# tdd-dojo：TDD 思考練習網站

練的是**思考**，不是寫程式：把需求拆成要驗證的行為、寫成測試案例、排出紅 → 綠 → 重構的順序、
下指令給 AI，再檢查 AI 交回來的成果有沒有偷懶。真正寫程式的專案在 CLI（Claude Code）做。

## 文件

| 文件 | 內容 |
|---|---|
| [docs/00_總覽.md](docs/00_總覽.md) | 目標、已確定的決定、技術選擇、費用、開發階段 |
| [docs/01_題目格式.md](docs/01_題目格式.md) | 題目 YAML 的格式、每種步驟怎麼作答與判分 |
| [docs/02_畫面流程.md](docs/02_畫面流程.md) | 每個頁面的內容與流程 |
| [docs/03_資料表.md](docs/03_資料表.md) | Postgres 資料表與存取規則 |
| [content/exercises/](content/exercises/) | 第一版的 5 題 |

## 狀態

階段 1（題目引擎）完成：讀題、格式驗證、判分、送到瀏覽器前拿掉答案。程式在 `src/engine/`，測試在 `test/engine/`。

```bash
npm install
npm test               # 執行測試
npm run check:content  # 檢查題目格式
npm run check          # 型別檢查＋測試＋題目檢查（CI 也跑這個）
```
