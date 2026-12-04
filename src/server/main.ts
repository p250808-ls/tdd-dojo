// 正式啟動點：Firebase 登入＋Postgres；變數放在 Railway Variables，缺少就不啟動
import { readFile } from "node:fs/promises";
import { loadExercises } from "../engine/index.js";
import { anonymousProbe, cachedSwitch } from "./anonymous.js";
import { createApp } from "./app.js";
import { firebaseVerifier } from "./auth.js";
import { createDb } from "./db.js";
import { aboutPath, emailList, exercisesDir, guidePath, introPath, uxIntroPath, serveWithWeb, switchOn } from "./serve.js";
import { createStore } from "./store.js";

const required = ["DATABASE_URL", "FIREBASE_API_KEY", "FIREBASE_AUTH_DOMAIN", "FIREBASE_PROJECT_ID"] as const;
const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error(`缺少環境變數：${missing.join(", ")}（請在 Railway 的 Variables 設定）`);
  process.exit(1);
}
const env = process.env as Record<(typeof required)[number], string>;

const adminEmails = emailList(process.env.ADMIN_EMAILS);
if (adminEmails.length === 0) console.warn("提醒：沒有設定 ADMIN_EMAILS，目前沒有管理員");

const backupToken = process.env.BACKUP_TOKEN;
if (backupToken && backupToken.length < 24) {
  console.error("BACKUP_TOKEN 太短（至少 24 個字元）");
  process.exit(1);
}
if (!backupToken) console.warn("提醒：沒有設定 BACKUP_TOKEN，每週自動備份不會運作");

// 訪客試用（Firebase 匿名登入）：ALLOW_GUESTS=true 才開放
const allowGuests = switchOn(process.env.ALLOW_GUESTS);
// 在 Firebase 主控台關掉匿名登入時，5 分鐘內自動隱藏訪客按鈕
const guestsAvailable = cachedSwitch(anonymousProbe(env.FIREBASE_API_KEY), 5 * 60_000);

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
  backupToken,
  allowGuests,
  guestsAvailable,
  store: createStore(createDb(env.DATABASE_URL)),
  verifyToken: firebaseVerifier(env.FIREBASE_PROJECT_ID),
  adminEmails,
  clientConfig: {
    firebase: {
      apiKey: env.FIREBASE_API_KEY,
      authDomain: env.FIREBASE_AUTH_DOMAIN,
      projectId: env.FIREBASE_PROJECT_ID,
    },
  },
});

serveWithWeb(app, `${exercises.length} 題，管理員 ${adminEmails.length} 人，訪客試用${allowGuests ? "開放" : "關閉"}`);
