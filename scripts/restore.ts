// 從備份檔還原到「空的」資料庫（資料庫有資料就拒絕，不會覆蓋）
// 用法：DATABASE_URL=... npm run db:restore -- <備份檔.json>
// 還原前先套 migration：DATABASE_URL=... npm run db:up
import { readFile } from "node:fs/promises";
import { createDb } from "../src/server/db.js";
import { BackupError, createStore } from "../src/server/store.js";

const file = process.argv[2];
const url = process.env.DATABASE_URL;
if (!file || !url) {
  console.error("用法：DATABASE_URL=... npm run db:restore -- <備份檔.json>");
  process.exit(1);
}

const db = createDb(url);
try {
  const data = JSON.parse(await readFile(file, "utf8")) as { tables?: Record<string, unknown[]> };
  await createStore(db).importAll(data);
  const t = data.tables ?? {};
  console.log(
    `還原完成：白名單 ${t.allowed_emails?.length ?? 0} 筆、使用者 ${t.users?.length ?? 0} 位、` +
      `作答 ${t.attempts?.length ?? 0} 次、步驟答案 ${t.step_answers?.length ?? 0} 筆`,
  );
} catch (error) {
  console.error(`還原失敗：${error instanceof BackupError || error instanceof SyntaxError ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
