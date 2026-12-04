// 本機開發和端到端測試用的啟動點：不用 Firebase，在登入頁輸入 Email 就能登入。
// 正式環境（main.ts）不會載入這個檔案。
import { readFile } from "node:fs/promises";
import { loadExercises } from "../engine/index.js";
import { createApp } from "./app.js";
import { AuthError, type VerifyToken, guestEmail } from "./auth.js";
import { createDb } from "./db.js";
import { aboutPath, emailList, exercisesDir, guidePath, introPath, uxIntroPath, serveWithWeb, switchOn } from "./serve.js";
import { createStore } from "./store.js";

if (process.env.NODE_ENV === "production") {
  console.error("dev.ts 不能在正式環境使用");
  process.exit(1);
}

/** 開發用 token：「dev:<email>」，名稱是 @ 前面的部分；訪客是「dev-guest:<代號>」 */
const devVerifier: VerifyToken = async (token) => {
  const guestId = token.startsWith("dev-guest:") ? token.slice(10) : "";
  if (/^[A-Za-z0-9-]{4,}$/.test(guestId)) {
    const uid = `dev-guest-${guestId}`;
    return { uid, email: guestEmail(uid), name: "訪客", guest: true };
  }
  const email = token.startsWith("dev:") ? token.slice(4).trim().toLowerCase() : "";
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new AuthError("開發用登入格式不對");
  return { uid: `dev-${email}`, email, name: email.split("@")[0]! };
};

const databaseUrl = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5432/tdd_dojo_dev?sslmode=disable";
const adminEmails = emailList(process.env.ADMIN_EMAILS ?? "admin@example.com");
// 開發模式預設開放訪客，ALLOW_GUESTS=false 可以關掉
const allowGuests = process.env.ALLOW_GUESTS === undefined || switchOn(process.env.ALLOW_GUESTS);
const exercises = await loadExercises(exercisesDir);
const intro = await readFile(introPath, "utf8");
const uxIntro = await readFile(uxIntroPath, "utf8");
const guide = await readFile(guidePath, "utf8");
const about = await readFile(aboutPath, "utf8");
const app = createApp({
  exercises,
  intro,
  uxIntro,
  guide,
  about,
  store: createStore(createDb(databaseUrl)),
  verifyToken: devVerifier,
  adminEmails,
  allowGuests,
  clientConfig: { dev: true },
});

serveWithWeb(app, `開發模式，${exercises.length} 題，管理員：${adminEmails.join(", ")}`);
