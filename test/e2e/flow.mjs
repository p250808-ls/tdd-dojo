// 瀏覽器端到端測試：從題目列表把第 1 題完整做完（需先 npm run build）
// 用法：node test/e2e/flow.mjs [截圖資料夾]
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// 用環境裡已安裝的 Playwright（不放進專案的相依套件，避免拖慢安裝）
const { chromium } = createRequire(import.meta.url)("playwright");

const PORT = 8799;
const BASE = `http://localhost:${PORT}`;
const shotDir = process.argv[2];

// detached：伺服器自成一個程序群組，結束時整組關掉（tsx 會再開子程序）
const server = spawn("node_modules/.bin/tsx", ["src/server/main.ts"], {
  env: { ...process.env, PORT: String(PORT) },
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

  // 題目列表
  await page.goto(BASE);
  await page.getByText("密碼強度檢查").waitFor();
  assert.equal(await page.locator(".card").count(), 5, "應該有 5 題");
  await shot(page, "01-list");

  // 開始第 1 題
  await page.locator('[data-exercise="password-strength"]').click();
  await page.getByRole("button", { name: "開始作答" }).click();

  // 第 1 步：文字題。還沒寫答案時不能交出
  console.log("…第 1 步：文字題。還沒寫答案時不能交出");
  await page.locator('[data-step="behaviors"]').waitFor();
  assert.ok(await page.getByRole("button", { name: "交出這一步" }).isDisabled(), "空白答案不能交出");
  await page.getByLabel("你的答案").fill("abc1234 → 太短\nabcd1234 → 通過");
  await shot(page, "02-step1");

  // 重新整理：答案和步驟都要保留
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

  // 回顧頁
  console.log("…回顧頁");
  await page.getByText(/總分 \d+(\.\d+)? 分/).waitFor();
  assert.equal(await page.locator(".step-card.review").count(), 7, "回顧頁列出 7 步");
  await shot(page, "08-review");

  // 回到列表：顯示已交卷
  console.log("…回到列表：顯示已交卷");
  await page.getByRole("link", { name: "← 題目列表" }).click();
  await page.locator('[data-exercise="password-strength"]').getByText(/已交卷/).waitFor();

  // 手機畫面
  console.log("…手機畫面");
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  phoneContext.setDefaultTimeout(10_000);
  const phone = await phoneContext.newPage();
  await phone.goto(`${BASE}/#/ex/cart-discount`);
  await phone.getByRole("button", { name: "開始作答" }).click();
  await phone.locator('[data-step="clarify"]').waitFor();
  await shot(phone, "09-phone");

  assert.deepEqual(errors, [], "瀏覽器裡不應該有錯誤");
  console.log("✓ 端到端測試通過：第 1 題從頭做到交卷");
} finally {
  await browser?.close();
  stopServer();
}
