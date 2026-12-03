// 本機開發和端到端測試用的啟動點：不用 Firebase，在登入頁輸入 Email 就能登入。
// 正式環境（main.ts）不會載入這個檔案。
import { readFile } from "node:fs/promises";
import { loadExercises } from "../engine/index.js";
import { createApp } from "./app.js";
import { AuthError, type VerifyToken } from "./auth.js";
import { createDb } from "./db.js";
import { emailList, exercisesDir, guidePath, introPath, serveWithWeb } from "./serve.js";
import { createStore } from "./store.js";

if (process.env.NODE_ENV === "production") {
  console.error("dev.ts 不能在正式環境使用");
  process.exit(1);
}

/** 開發用 token：「dev:<email>」，名稱是 @ 前面的部分 */
const devVerifier: VerifyToken = async (token) => {
  const email = token.startsWith("dev:") ? token.slice(4).trim().toLowerCase() : "";
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new AuthError("開發用登入格式不對");
  return { uid: `dev-${email}`, email, name: email.split("@")[0]! };
};

const databaseUrl = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5432/tdd_dojo_dev?sslmode=disable";
const adminEmails = emailList(process.env.ADMIN_EMAILS ?? "admin@example.com");
const exercises = await loadExercises(exercisesDir);
const intro = await readFile(introPath, "utf8");
const guide = await readFile(guidePath, "utf8");
const app = createApp({
  exercises,
  intro,
  guide,
  store: createStore(createDb(databaseUrl)),
  verifyToken: devVerifier,
  adminEmails,
  clientConfig: { dev: true },
});

serveWithWeb(app, `開發模式，${exercises.length} 題，管理員：${adminEmails.join(", ")}`);
