// 瀏覽器端到端測試：登入後把第 1 題完整做完，交卷後看到別人的答案（需先 npm run build）
// 用開發模式的伺服器（src/server/dev.ts，輸入 Email 就能登入）和一個全新的資料庫。
// 用法：TEST_DATABASE_URL=... node test/e2e/flow.mjs [截圖資料夾]
import { execFileSync, spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// 用環境裡已安裝的 Playwright（不放進專案的相依套件，避免拖慢安裝）
const { chromium } = createRequire(import.meta.url)("playwright");

const PORT = 8799;
const BASE = `http://localhost:${PORT}`;
const shotDir = process.argv[2];

// 全新的資料庫：先刪再建，套用 migration
if (!process.env.TEST_DATABASE_URL) throw new Error("需要設定 TEST_DATABASE_URL");
const dbUrl = new URL(process.env.TEST_DATABASE_URL);
dbUrl.pathname = "/tdd_dojo_e2e";
const DATABASE_URL = dbUrl.toString();
const dbmate = (...args) => execFileSync("node_modules/.bin/dbmate", ["--no-dump-schema", ...args], { env: { ...process.env, DATABASE_URL }, stdio: "ignore" });
dbmate("drop");
dbmate("up");
const pg = createRequire(import.meta.url)("pg");
const db = new pg.Client({ connectionString: DATABASE_URL });
await db.connect();
await db.query("insert into allowed_emails (email, added_by) values ('bob@example.com', 'e2e')");
await db.end();

// detached：伺服器自成一個程序群組，結束時整組關掉（tsx 會再開子程序）
const server = spawn("node_modules/.bin/tsx", ["src/server/dev.ts"], {
  env: { ...process.env, PORT: String(PORT), DATABASE_URL, ADMIN_EMAILS: "amy@example.com" },
  stdio: "ignore",
  detached: true,
});
const stopServer = () => {
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {}
};

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("伺服器沒有啟動");
}

const shot = async (page, name) => shotDir && page.screenshot({ path: `${shotDir}/${name}.png`, fullPage: true });

async function submitStep(page) {
  await page.getByRole("button", { name: "交出這一步" }).click();
  await page.getByRole("button", { name: "確定交出" }).click();
  await page.getByLabel("回饋").waitFor();
}

async function login(page, email) {
  await page.getByLabel(/Email/).fill(email);
  await page.getByRole("button", { name: "登入" }).click();
}

/** 直接用 API 把第 1 題做完（每步交一個合格的答案）；預設是 Bob */
async function bobFinishesExercise1(token = "dev:bob@example.com", who = "Bob") {
  const call = async (method, path, body) => {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert.ok(res.ok, `${method} ${path} → ${res.status}`);
    return res.json();
  };
  const attempt = await call("POST", "/api/attempts", { exerciseId: "password-strength" });
  const ex = await call("GET", `/api/exercises/password-strength?seed=${attempt.seed}`);
  for (const step of ex.steps) {
    const answer = {
      text: { text: `${who} 在「${step.title}」的答案` },
      order: { order: step.items?.map((i) => i.id) },
      choice: { selected: [step.options?.[0]?.id] },
      review: { selected: [step.options?.[0]?.id] },
      cli: { pasted: `${who} 貼的輸出` },
    }[step.type];
    await call("POST", `/api/attempts/${attempt.id}/steps/${step.id}/submit`, { answer });
  }
  await call("POST", `/api/attempts/${attempt.id}/finish`);
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // 分頁圖示
  for (const [path, type] of [["/favicon.svg", "image/svg+xml"], ["/apple-touch-icon.png", "image/png"]]) {
    const res = await fetch(`${BASE}${path}`);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get("content-type") ?? "", new RegExp(type.replace("+", "\\+")), path);
  }

  // 登入前就看得到說明
  console.log("…登入前看說明");
  await page.goto(BASE);
  await page.getByRole("link", { name: "看使用說明與常見問題" }).click();
  await page.getByRole("heading", { name: "常見問題", exact: true }).waitFor();
  await page.getByRole("link", { name: "← 回登入頁" }).click();

  // 登入前就看得到作品介紹（給面試官）
  console.log("…登入前看作品介紹");
  await page.getByRole("link", { name: "關於", exact: true }).click();
  await page.getByRole("heading", { name: "關於這個作品：Vibe Coding 道場" }).waitFor();
  await page.getByRole("heading", { name: "怎麼做出來的" }).waitFor();
  await page.getByRole("link", { name: "p250808@gmail.com" }).waitFor();
  await shot(page, "00-about");
  await page.getByRole("link", { name: "← 回登入頁" }).click();
  await page.getByRole("link", { name: "關於這個作品" }).waitFor();

  // 沒開通的帳號進不來
  console.log("…沒開通的帳號進不來");
  await login(page, "eve@example.com");
  await page.getByText("尚未開通").waitFor();
  await shot(page, "00-not-allowed");
  await page.getByRole("button", { name: "換一個帳號登入" }).click();
  errors.length = 0; // 上面的 403 是預期的，瀏覽器會記成錯誤

  // 登入後看到題目列表
  console.log("…登入後看到題目列表");
  await login(page, "amy@example.com");
  await page.getByText("密碼強度檢查").waitFor();
  // 第一次使用：提示看說明頁
  await page.locator(".guide-callout").click();
  await page.getByRole("heading", { name: "使用說明與常見問題" }).waitFor();
  await page.getByRole("heading", { name: "常見問題", exact: true }).waitFor();
  await shot(page, "01a-help");
  await page.getByRole("link", { name: "← 題目列表" }).click();
  await page.getByText("密碼強度檢查").waitFor();
  const total = (await (await fetch(`${BASE}/api/exercises`, { headers: { authorization: "Bearer dev:amy@example.com" } })).json()).length;
  assert.equal(await page.locator(".card").count(), total, "題目列表列出所有題目");
  await page.getByRole("heading", { name: "先看全貌" }).waitFor();
  await page.getByRole("heading", { name: "TDD 基礎" }).waitFor();
  await page.getByRole("heading", { name: "從畫面到測試" }).waitFor();
  assert.equal(await page.locator(".unit").first().getAttribute("data-unit"), "start", "「先看全貌」排在最前面");
  assert.equal(await page.locator('.unit[data-unit="start"] .card').count(), 1, "「先看全貌」有 1 題");
  assert.equal(await page.locator('.unit[data-unit="ux"] .card').count(), 5, "「從畫面到測試」有 5 題");
  await shot(page, "01-list");

  // 「從畫面到測試」單元的開始頁：顯示這個單元自己的說明
  await page.locator('[data-exercise="leave-states"]').click();
  await page.getByText("UX、UI、程式是什麼關係？畫面和 TDD 怎麼接起來？").waitFor();
  await page.getByRole("heading", { name: "畫面的狀態，就是測試案例" }).waitFor();
  await shot(page, "01b-ux-intro");
  await page.getByRole("link", { name: "← 題目列表" }).click();
  await page.getByText("密碼強度檢查").waitFor();

  // 開始第 1 題
  await page.locator('[data-exercise="password-strength"]').click();
  // 開始頁：訓練目的、完成目標、什麼是 TDD（第一次作答預設展開）
  await page.getByRole("heading", { name: "這題的訓練目的" }).waitFor();
  await page.locator('.stage-covered[data-stage="logic"]').waitFor(); // TDD 基礎在「資料＋API＋商業邏輯」
  await page.getByText("做完這題，你能夠…").waitFor();
  await page.getByRole("heading", { name: "什麼是 TDD（測試驅動開發）" }).waitFor();
  await shot(page, "01b-intro");
  await page.getByRole("button", { name: "開始作答" }).click();

  // 第 1 步：文字題。還沒寫答案時不能交出
  console.log("…第 1 步：文字題。還沒寫答案時不能交出");
  await page.locator('[data-step="behaviors"]').waitFor();
  assert.ok(await page.getByRole("button", { name: "交出這一步" }).isDisabled(), "空白答案不能交出");
  await page.getByLabel("你的答案").fill("abc1234 → 太短\nabcd1234 → 通過");
  await shot(page, "02-step1");

  // 存到伺服器後重新整理：答案和步驟都要保留
  await page.getByText("已暫存").waitFor();
  await page.reload();
  assert.equal(await page.getByLabel("你的答案").inputValue(), "abc1234 → 太短\nabcd1234 → 通過", "重新整理後暫存的答案還在");
  await submitStep(page);
  await page.getByText("參考答案").first().waitFor();
  await page.locator(".check-item input").first().check();
  assert.ok(await page.getByLabel("你的答案").getAttribute("readonly") !== null, "交出後不能修改");
  await shot(page, "03-step1-feedback");
  await page.getByRole("button", { name: "下一步 →" }).click();

  // 第 2 步：排序題。用按鈕調整順序
  console.log("…第 2 步：排序題。用按鈕調整順序");
  await page.locator('[data-step="order"]').waitFor();
  const firstBefore = await page.locator(".order-item").first().getAttribute("data-id");
  await page.locator(".order-item").nth(1).getByRole("button", { name: "往上移" }).click();
  const secondAfter = await page.locator(".order-item").nth(1).getAttribute("data-id");
  assert.equal(secondAfter, firstBefore, "往上移之後，原本第一個應該變第二個");
  await shot(page, "04-step2");
  await submitStep(page);
  await page.getByText(/本步得分 \d+ 分/).waitFor();
  await shot(page, "05-step2-feedback");
  await page.getByRole("button", { name: "下一步 →" }).click();

  // 第 3 步：文字題
  console.log("…第 3 步：文字題");
  await page.locator('[data-step="case"]').waitFor();
  await page.getByLabel("你的答案").fill("假設：abc1234\n當：檢查\n就應該：太短");
  await submitStep(page);
  await page.getByRole("button", { name: "下一步 →" }).click();

  // 第 4 步：單選題，選正確答案 → 100 分
  console.log("…第 4 步：單選題，選正確答案 → 100 分");
  await page.locator('[data-step="prompt"]').waitFor();
  await page.locator('input[value="red-first"]').check();
  await submitStep(page);
  await page.getByText("本步得分 100 分").waitFor();
  await page.getByRole("button", { name: "下一步 →" }).click();

  // 第 5 步：審查題，勾出 4 個正確的問題 → 100 分
  console.log("…第 5 步：審查題，勾出 4 個正確的問題 → 100 分");
  await page.locator('[data-step="review"]').waitFor();
  await page.getByText("AI 的回覆", { exact: true }).waitFor();
  for (const id of ["no-red", "no-boundary", "missing-rules", "no-multi"]) {
    await page.locator(`input[value="${id}"]`).check();
  }
  await shot(page, "06-step5");
  await submitStep(page);
  await page.getByText("本步得分 100 分").waitFor();
  await shot(page, "07-step5-feedback");
  await page.getByRole("button", { name: "下一步 →" }).click();

  // 第 6 步：文字題
  console.log("…第 6 步：文字題");
  await page.locator('[data-step="next"]').waitFor();
  await page.getByLabel("你的答案").fill("先補 8 個字元的測試，看到紅燈再修");
  await submitStep(page);
  await page.getByRole("button", { name: "下一步 →" }).click();

  // 第 7 步：寫驗收指令，然後交卷
  console.log("…第 7 步：寫驗收指令，然後交卷");
  await page.locator('[data-step="verify"]').waitFor();
  await page.getByLabel("你的答案").fill("你是驗收人員，不要修改任何檔案。請用白話列出所有測試……");
  await submitStep(page);
  await shot(page, "08a-verify-feedback");
  await page.getByRole("button", { name: "交卷" }).click();

  // 回顧頁：還沒有別人交卷
  console.log("…回顧頁");
  await page.getByText(/總分 \d+(\.\d+)? 分/).waitFor();
  assert.equal(await page.locator(".step-card.review").count(), 7, "回顧頁列出 7 步");
  await page.getByText("還沒有其他人交卷").waitFor();
  await shot(page, "08-review");

  // Bob 也交卷後，重新整理就看得到 Bob 的答案
  console.log("…Bob 交卷後看得到他的答案");
  await bobFinishesExercise1();
  await page.reload();
  await page.locator(".peer-chip", { hasText: "bob" }).waitFor();
  const peers = page.locator('[data-step="behaviors"] .peer-answers');
  await peers.getByText("看看別人怎麼答（1 人）").click();
  await peers.getByText("Bob 在「找出要驗證的行為」的答案").waitFor();
  await page.locator('[data-step="prompt"] .peer-stat').waitFor();
  await shot(page, "08b-peers");

  // 回到列表：顯示已交卷
  console.log("…回到列表：顯示已交卷");
  await page.getByRole("link", { name: "← 題目列表" }).click();
  await page.locator('[data-exercise="password-strength"]').getByText(/已交卷/).waitFor();

  // 管理頁：看到大家的進度、開通新同學、移除 Bob
  console.log("…管理頁");
  await page.getByRole("link", { name: "管理" }).click();
  await page.getByRole("heading", { name: "大家的進度" }).waitFor();
  await page.locator('tr[data-email="bob@example.com"]').getByText(/\d+(\.\d+)? 分/).waitFor();
  await page.locator('tr[data-email="amy@example.com"]').getByText("管理員").waitFor();
  await page.getByLabel("要開通的 Email").fill("cat@example.com");
  await page.getByRole("button", { name: "加入" }).click();
  await page.getByText("已開通 cat@example.com").waitFor();
  await page.getByText("傳給對方的邀請訊息").waitFor();
  await page.locator(".invite pre").getByText(/帳號是：cat@example\.com/).waitFor();
  await page.locator('li[data-email="bob@example.com"]').getByRole("button", { name: "移除…" }).click();
  await page.locator('li[data-email="bob@example.com"]').getByRole("button", { name: "移除", exact: true }).click();
  await page.getByText("已移除 bob@example.com").waitFor();
  await page.locator('tr[data-email="bob@example.com"]').getByText("已移除").waitFor();
  await shot(page, "10-admin");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "下載備份" }).click()]);
  assert.match(download.suggestedFilename(), /^tdd-dojo-backup-\d{8}-\d{4}\.json$/, "備份檔名");
  await page.getByText(/已下載 tdd-dojo-backup-/).waitFor();
  const bobMe = await fetch(`${BASE}/api/me`, { headers: { authorization: "Bearer dev:bob@example.com" } });
  assert.equal(bobMe.status, 403, "移除後 Bob 不能再使用");

  // 新開通的同學可以登入；不是管理員就看不到「管理」
  console.log("…新開通的同學登入");
  const catContext = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  catContext.setDefaultTimeout(10_000);
  const cat = await catContext.newPage();
  await cat.goto(BASE);
  await login(cat, "cat@example.com");
  await cat.getByText("cat，今天練哪一題？").waitFor();
  assert.equal(await cat.getByRole("link", { name: "管理" }).count(), 0, "一般使用者看不到管理連結");
  await cat.goto(`${BASE}/#/admin`);
  await cat.getByText("只有管理員可以使用這一頁").waitFor();

  // 開發流程圖：完整走一遍的引導題，每一步標出「你在這裡」
  console.log("…開發流程圖");
  await cat.goto(`${BASE}/#/ex/leave-walkthrough`);
  await cat.getByRole("heading", { name: "這題在整個開發流程的位置" }).waitFor();
  assert.equal(await cat.locator(".stage-map .stage-covered").count(), 7, "引導題走過全部 7 個階段");
  await cat.getByRole("button", { name: "開始作答" }).click();
  await cat.locator('[data-step="discovery"]').waitFor();
  await cat.locator('.stage-current[data-stage="discovery"]').getByText("你在這裡").waitFor();
  await cat.getByText("這一步在做：").waitFor();
  await shot(cat, "13-stage-map");
  await cat.getByRole("textbox").first().fill("員工、主管、人資");
  await cat.getByRole("button", { name: "交出這一步" }).click();
  await cat.getByRole("button", { name: "確定交出" }).click();
  await cat.getByRole("button", { name: "下一步" }).click();
  await cat.locator('.stage-current[data-stage="flow"]').waitFor();
  assert.equal(await cat.locator('.stage-done[data-stage="discovery"]').count(), 1, "前一個階段打勾");

  // 訪客試用：不用帳號就能作答；看不到同學的答案；管理員只看到人數
  console.log("…訪客試用");
  const guestContext = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  guestContext.setDefaultTimeout(10_000);
  const guest = await guestContext.newPage();
  await guest.goto(BASE);
  await guest.getByRole("button", { name: "以訪客身分試用" }).click();
  await guest.getByText("訪客，今天練哪一題？").waitFor();
  await guest.getByText("訪客試用中").waitFor();
  await guest.getByText(/你正在以訪客身分試用/).waitFor();
  assert.equal(await guest.getByRole("link", { name: "管理" }).count(), 0, "訪客看不到管理連結");
  await shot(guest, "11-guest-list");
  const guestId = await guest.evaluate(() => sessionStorage.getItem("tdd-dojo:dev-guest"));
  await bobFinishesExercise1(`dev-guest:${guestId}`, "訪客");
  await guest.goto(`${BASE}/#/ex/password-strength/review`);
  await guest.reload(); // 進度是用 API 交的，重新載入才看得到
  await guest.getByText("訪客看不到其他同學的答案（保護同學的隱私）").waitFor();
  assert.equal(await guest.getByText("Bob", { exact: false }).count(), 0, "訪客看不到 Bob 的名稱和答案");
  await shot(guest, "12-guest-review");
  guest.on("dialog", (d) => void d.accept());
  await guest.getByRole("button", { name: "結束試用" }).click();
  await guest.getByRole("button", { name: "以訪客身分試用" }).waitFor();
  await page.reload();
  await page.getByText("另外有 1 位訪客試用過（訪客不列在表裡）。").waitFor();
  assert.equal(await page.locator('tr[data-email$="@guest.invalid"]').count(), 0, "進度表不列訪客");

  // 手機畫面
  console.log("…手機畫面");
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  phoneContext.setDefaultTimeout(10_000);
  const phone = await phoneContext.newPage();
  await phone.goto(`${BASE}/#/ex/cart-discount`);
  await login(phone, "amy@example.com");
  await phone.getByRole("button", { name: "開始作答" }).click();
  await phone.locator('[data-step="clarify"]').waitFor();
  await shot(phone, "09-phone");

  assert.deepEqual(errors, [], "瀏覽器裡不應該有錯誤");
  console.log("✓ 端到端測試通過：登入、第 1 題從頭做到交卷、看到別人的答案、管理白名單、訪客試用");
} finally {
  await browser?.close();
  stopServer();
}
