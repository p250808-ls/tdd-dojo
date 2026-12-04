import { createHash, timingSafeEqual } from "node:crypto";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  AnswerError,
  type Exercise,
  type ExerciseRef,
  ProgressError,
  exerciseStatus,
  finishAttempt,
  recordSubmission,
  saveDraft,
  setSelfCheck,
  submitStep,
  toPublicExercise,
} from "../engine/index.js";
import { AuthError, type VerifyToken } from "./auth.js";
import { peerView } from "./peers.js";
import { type Backup, BackupError, NotFoundError, type Store } from "./store.js";

const MAX_BODY_BYTES = 100 * 1024;

export interface AppOptions {
  exercises: Exercise[];
  store: Store;
  verifyToken: VerifyToken;
  /** 管理員（不用列在白名單也能登入），小寫 Email */
  adminEmails: string[];
  /** 前端登入用的設定（GET /api/config 原樣回傳，不放秘密） */
  clientConfig: unknown;
  /** 排序題打亂用的 seed，測試時可以固定 */
  seed?: () => number;
  /** 共用的「什麼是 TDD」說明（Markdown，content/tdd-intro.md） */
  intro: string;
  /** 「從畫面到測試」單元的開場說明（Markdown，content/ux-intro.md） */
  uxIntro: string;
  /** 給使用者的使用說明（Markdown，content/guide.md） */
  guide: string;
  /** 作品介紹（Markdown，content/about.md） */
  about: string;
  /** 自動備份用的密碼（Railway 的 BACKUP_TOKEN）；沒設定就不開放 /api/backup */
  backupToken?: string;
  /** 開放訪客試用（Firebase 匿名登入，不用白名單）；訪客看不到同學的答案 */
  allowGuests?: boolean;
  /** Firebase 現在有沒有開匿名登入（預設當作有開）；關掉時訪客按鈕不顯示、訪客不能使用 */
  guestsAvailable?: () => Promise<boolean>;
}

interface Me {
  userId: string;
  email: string;
  name: string;
  isAdmin: boolean;
  isGuest: boolean;
}

type Env = { Variables: { me: Me } };

const answerBody = z.object({ answer: z.unknown().refine((v) => v !== undefined) });
const startBody = z.object({ exerciseId: z.string() });
const selfCheckBody = z.object({ checked: z.array(z.int().min(0)).max(50) });
const emailBody = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/),
});

class BadRequest extends Error {}

/** API（不含提供網頁檔案的部分，那在 main.ts） */
export function createApp(options: AppOptions): Hono<Env> {
  const { store } = options;
  const byId = new Map(options.exercises.map((e) => [e.id, e]));
  const admins = new Set(options.adminEmails.map((e) => e.toLowerCase()));
  const newSeed = options.seed ?? (() => Math.floor(Math.random() * 2 ** 31));
  const refOf = (e: Exercise): ExerciseRef => ({ id: e.id, version: e.version, stepIds: e.steps.map((s) => s.id) });

  const app = new Hono<Env>();

  app.onError((error, c) => {
    if (error instanceof BadRequest || error instanceof AnswerError || error instanceof BackupError) return c.json({ error: error.message }, 400);
    if (error instanceof NotFoundError) return c.json({ error: error.message }, 404);
    if (error instanceof ProgressError) return c.json({ error: error.message }, 409);
    console.error("API 錯誤：", error instanceof Error ? error.message : error);
    return c.json({ error: "伺服器發生錯誤" }, 500);
  });

  app.get("/api/health", (c) => c.json({ ok: true }));
  const guestsOpen = async () => options.allowGuests === true && (await (options.guestsAvailable?.() ?? true));
  app.get("/api/config", async (c) => {
    // 有設定開放訪客時，才告訴前端現在要不要顯示訪客按鈕
    if (options.allowGuests === undefined) return c.json(options.clientConfig);
    return c.json({ ...(options.clientConfig as object), guest: await guestsOpen() });
  });
  // 使用說明不用登入：登入前的疑問（怎麼登入、為什麼進不去）也要能回答
  app.get("/api/guide", (c) => c.json({ markdown: options.guide }));
  // 作品介紹不用登入：給還沒有帳號的人（例如面試官）看
  app.get("/api/about", (c) => c.json({ markdown: options.about }));

  // 自動備份（GitHub Actions 每週呼叫）：用備份密碼，不用登入
  app.get("/api/backup", async (c) => {
    if (!options.backupToken) return c.json({ error: "找不到" }, 404);
    if (!sameSecret(c.req.header("x-backup-token") ?? "", options.backupToken)) {
      return c.json({ error: "備份密碼不對" }, 401);
    }
    return sendBackup(c, await store.exportAll());
  });

  // 以下都要登入，而且在白名單（或是管理員、開放時的訪客）
  app.use("/api/*", async (c, next) => {
    const token = c.req.header("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return c.json({ error: "請先登入" }, 401);
    let user;
    try {
      user = await options.verifyToken(token);
    } catch (error) {
      if (error instanceof AuthError) return c.json({ error: error.message }, 401);
      throw error;
    }
    const isGuest = user.guest === true;
    const isAdmin = !isGuest && admins.has(user.email);
    if (isGuest && !(await guestsOpen())) return c.json({ error: "目前不開放訪客試用" }, 403);
    if (!isGuest && !isAdmin && !(await store.isAllowed(user.email))) {
      return c.json({ error: "尚未開通，請聯絡管理員" }, 403);
    }
    const userId = await store.login(user);
    c.set("me", { userId, email: user.email, name: user.name, isAdmin, isGuest });
    await next();
  });

  app.use("/api/*", bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "答案太長了" }, 413) }));

  app.get("/api/intro", (c) => {
    const unit = c.req.query("unit") ?? "tdd";
    if (unit === "tdd") return c.json({ markdown: options.intro });
    // 先看全貌和從畫面到測試共用整套流程的說明
    if (unit === "ux" || unit === "start") return c.json({ markdown: options.uxIntro });
    return c.json({ error: "沒有這個單元" }, 400);
  });

  app.get("/api/me", (c) => {
    const { email, name, isAdmin, isGuest } = c.get("me");
    return c.json(isGuest ? { email, name, isAdmin, isGuest } : { email, name, isAdmin });
  });

  app.get("/api/exercises", (c) =>
    c.json(
      options.exercises.map((e) => ({
        id: e.id,
        version: e.version,
        title: e.title,
        level: e.level,
        minutes: e.minutes,
        cli: e.cli ?? false,
        skills: e.skills,
        summary: e.summary,
        stepIds: e.steps.map((s) => s.id),
        ...(e.unit && e.unit !== "tdd" ? { unit: e.unit } : {}),
      })),
    ),
  );

  app.get("/api/exercises/:id", (c) => {
    const exercise = byId.get(c.req.param("id"));
    if (!exercise) return c.json({ error: "找不到這題" }, 404);
    const seed = Number(c.req.query("seed"));
    if (!Number.isInteger(seed)) return c.json({ error: "seed 必須是整數" }, 400);
    return c.json(toPublicExercise(exercise, seed));
  });

  app.get("/api/exercises/:id/peers", async (c) => {
    const exercise = byId.get(c.req.param("id"));
    if (!exercise) return c.json({ error: "找不到這題" }, 404);
    const { userId, isGuest } = c.get("me");
    if (isGuest) return c.json({ error: "訪客看不到其他同學的答案（保護同學的隱私）" }, 403);
    if (!(await store.hasSubmitted(userId, exercise.id))) {
      return c.json({ error: "交卷後才看得到別人的答案" }, 403);
    }
    return c.json(peerView(exercise, await store.peers(userId, refOf(exercise))));
  });

  app.get("/api/progress", async (c) => c.json(await store.progress(c.get("me").userId)));

  app.post("/api/attempts", async (c) => {
    const { exerciseId } = await parseBody(c, startBody, "需要 exerciseId");
    const exercise = byId.get(exerciseId);
    if (!exercise) return c.json({ error: "找不到這題" }, 404);
    return c.json(await store.start(c.get("me").userId, refOf(exercise), newSeed()), 201);
  });

  /** 找出這次作答對應的題目和步驟；題目已改版就不能繼續 */
  async function locate(c: Context<Env>) {
    const { userId } = c.get("me");
    const attemptId = c.req.param("id")!;
    const attempt = (await store.progress(userId)).attempts.find((a) => a.id === attemptId);
    if (!attempt) throw new NotFoundError("找不到這次作答");
    const exercise = byId.get(attempt.exerciseId);
    if (!exercise || exercise.version !== attempt.exerciseVersion) {
      throw new ProgressError("題目已經更新，請重新開始這題");
    }
    const stepId = c.req.param("stepId");
    const step = stepId === undefined ? undefined : exercise.steps.find((s) => s.id === stepId);
    if (stepId !== undefined && !step) throw new NotFoundError("找不到這一步");
    return { userId, attemptId, exercise, step: step! };
  }

  app.put("/api/attempts/:id/steps/:stepId/draft", async (c) => {
    const { userId, attemptId, step } = await locate(c);
    const { answer } = await parseBody(c, answerBody, "需要 answer");
    return c.json(await store.change(userId, attemptId, (p) => saveDraft(p, attemptId, step.id, answer)));
  });

  app.post("/api/attempts/:id/steps/:stepId/submit", async (c) => {
    const { userId, attemptId, step } = await locate(c);
    const { answer } = await parseBody(c, answerBody, "需要 answer");
    const feedback = submitStep(step, answer);
    return c.json(await store.change(userId, attemptId, (p) => recordSubmission(p, attemptId, step.id, answer, feedback)));
  });

  app.put("/api/attempts/:id/steps/:stepId/self-check", async (c) => {
    const { userId, attemptId, step } = await locate(c);
    const { checked } = await parseBody(c, selfCheckBody, "checked 必須是數字清單");
    return c.json(await store.change(userId, attemptId, (p) => setSelfCheck(p, attemptId, step.id, checked)));
  });

  app.post("/api/attempts/:id/finish", async (c) => {
    const { userId, attemptId, exercise } = await locate(c);
    const now = new Date().toISOString();
    return c.json(await store.change(userId, attemptId, (p) => finishAttempt(p, attemptId, refOf(exercise), now)));
  });

  // 管理：只有 ADMIN_EMAILS 的人
  app.use("/api/admin/*", async (c, next) => {
    if (!c.get("me").isAdmin) return c.json({ error: "只有管理員可以使用" }, 403);
    await next();
  });

  app.get("/api/admin/allowed", async (c) => c.json(await store.allowedEmails()));

  app.get("/api/admin/backup", async (c) => sendBackup(c, await store.exportAll()));

  app.post("/api/admin/allowed", async (c) => {
    const { email } = await parseBody(c, emailBody, "Email 格式不對");
    const added = await store.allow(email, c.get("me").email);
    const entry = (await store.allowedEmails()).find((e) => e.email === email);
    return c.json(entry, added ? 201 : 200);
  });

  app.delete("/api/admin/allowed/:email", async (c) => {
    const removed = await store.disallow(c.req.param("email"));
    if (!removed) return c.json({ error: "這個 Email 不在白名單裡" }, 404);
    return c.json({ ok: true });
  });

  app.get("/api/admin/progress", async (c) => {
    const allowed = new Set((await store.allowedEmails()).map((e) => e.email));
    const people = (await store.everyone()).map((u) => {
      const isAdmin = admins.has(u.email);
      const statuses = Object.fromEntries(options.exercises.map((e) => [e.id, exerciseStatus(u.progress, refOf(e))]));
      return { name: u.name, email: u.email, lastLoginAt: u.lastLoginAt, allowed: isAdmin || allowed.has(u.email), isAdmin, statuses };
    });
    const exercises = options.exercises.map((e) => ({ id: e.id, title: e.title, stepCount: e.steps.length }));
    return c.json({ exercises, people, guests: await store.guestCount() });
  });

  app.all("/api/*", (c) => c.json({ error: "找不到" }, 404));

  return app;
}

async function parseBody<T>(c: Context<Env>, schema: z.ZodType<T>, message: string): Promise<T> {
  let json: unknown;
  try {
    json = await c.req.json();
  } catch {
    throw new BadRequest("內容不是 JSON");
  }
  const body = schema.safeParse(json);
  if (!body.success) throw new BadRequest(message);
  return body.data;
}

/** 備份檔下載：檔名用台灣時間，例如 tdd-dojo-backup-20261204-0315.json */
function sendBackup(c: Context, backup: Backup) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(backup.exportedAt))
      .map((p) => [p.type, p.value]),
  );
  const name = `tdd-dojo-backup-${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}.json`;
  console.log(`備份：${backup.tables.users.length} 位使用者、${backup.tables.attempts.length} 次作答`);
  c.header("content-disposition", `attachment; filename="${name}"`);
  return c.json(backup);
}

/** 比對密碼，花的時間和內容無關（避免被逐字猜出來） */
function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
