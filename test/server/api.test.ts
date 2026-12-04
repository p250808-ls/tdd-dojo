import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { loadExercises, parseExercise } from "../../src/engine/index.js";
import { createApp } from "../../src/server/app.js";
import { AuthError, type VerifyToken } from "../../src/server/auth.js";
import { createStore } from "../../src/server/store.js";
import { useTestDb } from "../helpers/db.js";

const demo = parseExercise({
  id: "demo",
  version: 1,
  title: "示範",
  level: 1,
  minutes: 5,
  skills: ["拆需求"],
  summary: "摘要",
  requirement: "需求",
  goal: "目的",
  outcomes: ["目標"],
  steps: [
    { id: "t", type: "text", title: "文字", prompt: "說明", reference: "參考答案", checklist: ["一", "二"] },
    { id: "c", type: "choice", title: "選擇", prompt: "說明", options: [
      { id: "a", text: "A", correct: true, why: "對" },
      { id: "b", text: "B", correct: false, why: "錯" },
    ] },
  ],
});
const uxDemo = parseExercise({
  id: "ux-demo",
  unit: "ux",
  version: 1,
  title: "畫面示範",
  level: 1,
  minutes: 5,
  skills: ["畫面狀態"],
  summary: "摘要",
  requirement: "需求",
  goal: "目的",
  outcomes: ["目標"],
  steps: [{ id: "t", type: "text", title: "文字", prompt: "說明", reference: "參考答案", checklist: ["一"] }],
});
const exercises = [...(await loadExercises(join(import.meta.dirname, "../../content/exercises"))), uxDemo, demo];
const password = exercises.find((e) => e.id === "password-strength")!;

const testDb = useTestDb();
let app: ReturnType<typeof createApp>;

// 測試用的登入：token 寫成 "good:<email>:<name>"
// 訪客（匿名登入）寫成 "guest:<uid>"
const verifyToken: VerifyToken = async (token) => {
  const [kind, email, name] = token.split(":");
  if (kind === "guest" && email) return { uid: email, email: `${email}@guest.invalid`, name: "訪客", guest: true };
  if (kind !== "good" || !email || !name) throw new AuthError("登入已失效，請重新登入");
  return { uid: `uid-${email}`, email, name };
};
const AMY = "good:amy@example.com:Amy";
const BOB = "good:bob@example.com:Bob";
const ADMIN = "good:boss@example.com:Boss";

const GUEST = "guest:g1";

function makeApp(extra: { allowGuests?: boolean; guestsAvailable?: () => Promise<boolean> } = {}) {
  return createApp({
    exercises,
    store: createStore(testDb.db()),
    verifyToken,
    adminEmails: ["boss@example.com"],
    clientConfig: { firebase: { apiKey: "k", authDomain: "d", projectId: "p" } },
    seed: () => 7,
    intro: "# 什麼是 TDD",
    uxIntro: "# 從畫面到測試",
    guide: "# 使用說明",
    about: "# 關於這個作品",
    backupToken: "secret-backup-token-0123456789",
    ...extra,
  });
}

beforeEach(async () => {
  await testDb.db().insertInto("allowed_emails").values([
    { email: "amy@example.com", added_by: "test" },
    { email: "bob@example.com", added_by: "test" },
  ]).execute();
  app = makeApp();
});

function call(method: string, path: string, options: { token?: string | null; body?: unknown } = {}) {
  const token = options.token === undefined ? AMY : options.token;
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const body = typeof options.body === "string" ? options.body : options.body === undefined ? undefined : JSON.stringify(options.body);
  return app.request(path, { method, headers, body });
}
const get = (path: string, token?: string | null) => call("GET", path, { token });

async function startDemo(token = AMY) {
  const res = await call("POST", "/api/attempts", { token, body: { exerciseId: "demo" } });
  return ((await res.json()) as { id: string }).id;
}
async function finishDemo(token = AMY, text = "我的答案") {
  const id = await startDemo(token);
  await call("POST", `/api/attempts/${id}/steps/t/submit`, { token, body: { answer: { text } } });
  await call("POST", `/api/attempts/${id}/steps/c/submit`, { token, body: { answer: { selected: ["a"] } } });
  await call("POST", `/api/attempts/${id}/finish`, { token });
  return id;
}

describe("不用登入的網址", () => {
  it("GET /api/health 回傳 ok", async () => {
    const res = await get("/api/health", null);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("GET /api/config 回傳前端登入用的設定", async () => {
    const res = await get("/api/config", null);
    expect(await res.json()).toEqual({ firebase: { apiKey: "k", authDomain: "d", projectId: "p" } });
  });
});

describe("GET /api/guide 使用說明", () => {
  it("不用登入也拿得到使用說明（登入前的疑問也要能回答）", async () => {
    expect(await (await get("/api/guide", null)).json()).toEqual({ markdown: "# 使用說明" });
  });
});

describe("GET /api/about 關於這個作品", () => {
  it("不用登入也看得到作品介紹（給還沒有帳號的人，例如面試官）", async () => {
    const res = await get("/api/about", null);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ markdown: "# 關於這個作品" });
  });
});

describe("GET /api/intro 什麼是 TDD", () => {
  it("登入後拿得到共用的說明（Markdown）", async () => {
    expect(await (await get("/api/intro")).json()).toEqual({ markdown: "# 什麼是 TDD" });
    expect((await get("/api/intro", null)).status).toBe(401);
  });

  it("「從畫面到測試」單元有自己的開場說明；不認得的單元 → 400", async () => {
    expect(await (await get("/api/intro?unit=ux")).json()).toEqual({ markdown: "# 從畫面到測試" });
    expect(await (await get("/api/intro?unit=tdd")).json()).toEqual({ markdown: "# 什麼是 TDD" });
    expect((await get("/api/intro?unit=nope")).status).toBe(400);
  });

  it("「先看全貌」用整套流程的說明（和從畫面到測試同一份）；題目列表標上 unit: start", async () => {
    expect(await (await get("/api/intro?unit=start")).json()).toEqual({ markdown: "# 從畫面到測試" });
    const list = (await (await get("/api/exercises")).json()) as Record<string, unknown>[];
    expect(list.find((e) => e.id === "leave-walkthrough")).toMatchObject({ unit: "start" });
  });
});

describe("登入與白名單", () => {
  it("沒有 token → 401", async () => {
    const res = await get("/api/exercises", null);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "請先登入" });
  });

  it("token 無效 → 401", async () => {
    expect((await get("/api/exercises", "bad")).status).toBe(401);
  });

  it("不在白名單 → 403，而且不建立任何資料", async () => {
    const res = await get("/api/me", "good:eve@example.com:Eve");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "尚未開通，請聯絡管理員" });
    expect(await testDb.db().selectFrom("users").selectAll().execute()).toEqual([]);
  });

  it("GET /api/me：白名單的人可以進來；ADMIN_EMAILS 的人不用列在白名單", async () => {
    expect(await (await get("/api/me")).json()).toEqual({ email: "amy@example.com", name: "Amy", isAdmin: false });
    expect(await (await get("/api/me", ADMIN)).json()).toEqual({ email: "boss@example.com", name: "Boss", isAdmin: true });
  });
});

describe("訪客試用（匿名登入）", () => {
  it("沒有開放訪客 → 403，而且不建立任何資料", async () => {
    const res = await get("/api/me", GUEST);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "目前不開放訪客試用" });
    expect(await testDb.db().selectFrom("users").selectAll().execute()).toEqual([]);
  });

  it("開放訪客 → 不用白名單就能進來，標成訪客，不是管理員", async () => {
    app = makeApp({ allowGuests: true });
    const res = await get("/api/me", GUEST);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email: "g1@guest.invalid", name: "訪客", isAdmin: false, isGuest: true });
    expect((await get("/api/admin/progress", GUEST)).status).toBe(403);
  });

  it("訪客可以作答、交卷，紀錄留在自己的帳號", async () => {
    app = makeApp({ allowGuests: true });
    await finishDemo(GUEST);
    const progress = (await (await get("/api/progress", GUEST)).json()) as { attempts: { status: string; score: number }[] };
    expect(progress.attempts).toMatchObject([{ status: "submitted", score: 100 }]);
  });

  it("保護同學隱私：訪客看不到別人的答案，同學也看不到訪客的答案", async () => {
    app = makeApp({ allowGuests: true });
    await finishDemo(BOB, "Bob 的答案");
    await finishDemo(GUEST, "訪客的答案");
    const res = await get("/api/exercises/demo/peers", GUEST);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "訪客看不到其他同學的答案（保護同學的隱私）" });
    await finishDemo(AMY);
    const view = (await (await get("/api/exercises/demo/peers")).json()) as { people: { name: string }[]; stats: unknown };
    expect(view.people.map((p) => p.name)).toEqual(["Bob"]);
    expect(view.stats).toEqual({ c: { count: 1, average: 1 } });
  });

  it("登入頁要不要顯示訪客按鈕：開放而且 Firebase 有開匿名登入才顯示", async () => {
    const config = async () => ((await (await get("/api/config", null)).json()) as { guest?: boolean }).guest;
    app = makeApp({ allowGuests: true, guestsAvailable: async () => true });
    expect(await config()).toBe(true);
    app = makeApp({ allowGuests: true, guestsAvailable: async () => false });
    expect(await config()).toBe(false);
    app = makeApp({ allowGuests: false, guestsAvailable: async () => true });
    expect(await config()).toBe(false);
  });

  it("Firebase 關掉匿名登入 → 已經登入的訪客也不能再用", async () => {
    app = makeApp({ allowGuests: true, guestsAvailable: async () => false });
    const res = await get("/api/me", GUEST);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "目前不開放訪客試用" });
  });

  it("管理員的進度表不列訪客，只顯示有幾位訪客試用過", async () => {
    app = makeApp({ allowGuests: true });
    await get("/api/me", GUEST);
    await get("/api/me", "guest:g2");
    await get("/api/me");
    const body = (await (await get("/api/admin/progress", ADMIN)).json()) as { people: { name: string }[]; guests: number };
    expect(body.people.map((p) => p.name)).toEqual(["Amy", "Boss"]);
    expect(body.guests).toBe(2);
  });
});

describe("GET /api/exercises 題目列表", () => {
  it("依順序列出每題的摘要和步驟 id，不含步驟內容", async () => {
    const res = await get("/api/exercises");
    expect(res.status).toBe(200);
    const list = (await res.json()) as Record<string, unknown>[];
    expect(list.map((e) => e.id)).toEqual(exercises.map((e) => e.id));
    expect(list[0]).toEqual({
      id: "password-strength",
      version: password.version,
      title: "密碼強度檢查",
      level: 1,
      minutes: password.minutes,
      cli: false,
      skills: password.skills,
      summary: password.summary,
      stepIds: password.steps.map((s) => s.id),
    });
    expect(list[4]).toMatchObject({ id: "todo-api-cli", cli: true });
  });

  it("「從畫面到測試」單元的題目標上 unit: ux", async () => {
    const list = (await (await get("/api/exercises")).json()) as Record<string, unknown>[];
    expect(list.find((e) => e.id === "ux-demo")).toMatchObject({ unit: "ux" });
  });
});

describe("GET /api/exercises/:id 題目內容", () => {
  it("回傳拿掉答案的題目", async () => {
    const res = await get("/api/exercises/password-strength?seed=7");
    expect(res.status).toBe(200);
    const body = JSON.stringify(await res.json());
    expect(body).toContain("密碼強度檢查");
    expect(body).not.toContain('"correct"');
    expect(body).not.toContain('"reference"');
  });

  it("同一個 seed → 排序項目的順序一樣；不同 seed 可能不同", async () => {
    const orderOf = async (seed: number) => {
      const res = await get(`/api/exercises/password-strength?seed=${seed}`);
      const ex = (await res.json()) as { steps: { id: string; items?: { id: string }[] }[] };
      return ex.steps.find((s) => s.id === "order")!.items!.map((i) => i.id).join(",");
    };
    expect(await orderOf(3)).toBe(await orderOf(3));
    const orders = new Set(await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(orderOf)));
    expect(orders.size).toBeGreaterThan(1);
  });

  it("沒有 seed 或 seed 不是整數 → 400", async () => {
    expect((await get("/api/exercises/password-strength")).status).toBe(400);
    expect((await get("/api/exercises/password-strength?seed=abc")).status).toBe(400);
  });

  it("不存在的題目 → 404", async () => {
    expect((await get("/api/exercises/nope?seed=1")).status).toBe(404);
  });
});

describe("作答", () => {
  it("POST /api/attempts 開始作答 → 201，seed 由伺服器決定", async () => {
    const res = await call("POST", "/api/attempts", { body: { exerciseId: "demo" } });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ exerciseId: "demo", exerciseVersion: 1, seed: 7, status: "in_progress" });
  });

  it("同一題已在作答中 → 409；不存在的題目 → 404；少了 exerciseId → 400", async () => {
    await startDemo();
    const again = await call("POST", "/api/attempts", { body: { exerciseId: "demo" } });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "這題已經在作答中" });
    expect((await call("POST", "/api/attempts", { body: { exerciseId: "nope" } })).status).toBe(404);
    expect((await call("POST", "/api/attempts", { body: {} })).status).toBe(400);
  });

  it("暫存草稿 → GET /api/progress 看得到，別人看不到", async () => {
    const id = await startDemo();
    const res = await call("PUT", `/api/attempts/${id}/steps/t/draft`, { body: { answer: { text: "草稿" } } });
    expect(res.status).toBe(200);
    const progress = (await (await get("/api/progress")).json()) as { attempts: { steps: Record<string, unknown> }[] };
    expect(progress.attempts[0]!.steps.t).toEqual({ answer: { text: "草稿" }, submitted: false, selfCheck: [] });
    expect(await (await get("/api/progress", BOB)).json()).toEqual({ version: 1, attempts: [] });
  });

  it("不能動別人的作答 → 404", async () => {
    const id = await startDemo();
    const res = await call("PUT", `/api/attempts/${id}/steps/t/draft`, { token: BOB, body: { answer: { text: "x" } } });
    expect(res.status).toBe(404);
    expect((await call("PUT", "/api/attempts/abc/steps/t/draft", { body: { answer: { text: "x" } } })).status).toBe(404);
  });
});

describe("POST /api/attempts/:id/steps/:stepId/submit 交出一步", () => {
  it("判分並回傳交出後才看得到的內容", async () => {
    const id = await startDemo();
    const res = await call("POST", `/api/attempts/${id}/steps/c/submit`, { body: { answer: { selected: ["a"] } } });
    expect(res.status).toBe(200);
    const attempt = (await res.json()) as { steps: { c: { submitted: boolean; feedback: { score: number; options: { id: string; why: string }[] } } } };
    expect(attempt.steps.c.submitted).toBe(true);
    expect(attempt.steps.c.feedback.score).toBe(1);
    expect(attempt.steps.c.feedback.options.find((o) => o.id === "b")!.why).toBe("錯");
  });

  it("答案不合理 → 400，並說明原因", async () => {
    const id = await startDemo();
    const res = await call("POST", `/api/attempts/${id}/steps/c/submit`, { body: { answer: { selected: ["a", "b"] } } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "單選題只能選一個" });
  });

  it("少了 answer 或不是 JSON → 400", async () => {
    const id = await startDemo();
    expect((await call("POST", `/api/attempts/${id}/steps/c/submit`, { body: {} })).status).toBe(400);
    expect((await call("POST", `/api/attempts/${id}/steps/c/submit`, { body: "這不是 JSON" })).status).toBe(400);
  });

  it("已經交出的步驟不能再交 → 409", async () => {
    const id = await startDemo();
    await call("POST", `/api/attempts/${id}/steps/t/submit`, { body: { answer: { text: "一" } } });
    const res = await call("POST", `/api/attempts/${id}/steps/t/submit`, { body: { answer: { text: "二" } } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "這一步已經交出" });
  });

  it("作答途中題目改版了 → 409，請使用者重新開始", async () => {
    const store = createStore(testDb.db());
    const userId = await store.login({ uid: "uid-amy@example.com", email: "amy@example.com", name: "Amy" });
    const old = await store.start(userId, { id: "demo", version: 0, stepIds: ["t", "c"] }, 1);
    const res = await call("POST", `/api/attempts/${old.id}/steps/c/submit`, { body: { answer: { selected: ["a"] } } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "題目已經更新，請重新開始這題" });
  });

  it("不存在的步驟 → 404", async () => {
    const id = await startDemo();
    expect((await call("POST", `/api/attempts/${id}/steps/nope/submit`, { body: { answer: { text: "x" } } })).status).toBe(404);
  });

  it("答案超過 100 KB → 413", async () => {
    const id = await startDemo();
    const res = await call("POST", `/api/attempts/${id}/steps/t/submit`, { body: { answer: { text: "很長".repeat(60_000) } } });
    expect(res.status).toBe(413);
  });
});

describe("自評與交卷", () => {
  it("交出後才能自評；勾選存起來", async () => {
    const id = await startDemo();
    const early = await call("PUT", `/api/attempts/${id}/steps/t/self-check`, { body: { checked: [0] } });
    expect(early.status).toBe(409);
    await call("POST", `/api/attempts/${id}/steps/t/submit`, { body: { answer: { text: "一" } } });
    const res = await call("PUT", `/api/attempts/${id}/steps/t/self-check`, { body: { checked: [1, 0] } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { steps: { t: { selfCheck: number[] } } }).steps.t.selfCheck).toEqual([0, 1]);
    expect((await call("PUT", `/api/attempts/${id}/steps/t/self-check`, { body: { checked: ["a"] } })).status).toBe(400);
  });

  it("還有步驟沒交出 → 409；全部交出後交卷，算出總分", async () => {
    const id = await startDemo();
    const early = await call("POST", `/api/attempts/${id}/finish`);
    expect(early.status).toBe(409);
    expect(await early.json()).toEqual({ error: "還有步驟沒有交出" });
    await call("POST", `/api/attempts/${id}/steps/t/submit`, { body: { answer: { text: "一" } } });
    await call("POST", `/api/attempts/${id}/steps/c/submit`, { body: { answer: { selected: ["b"] } } });
    const res = await call("POST", `/api/attempts/${id}/finish`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "submitted", score: 0 });
  });
});

describe("GET /api/exercises/:id/peers 看別人的答案", () => {
  it("自己還沒交卷 → 403", async () => {
    await finishDemo(BOB);
    const res = await get("/api/exercises/demo/peers");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "交卷後才看得到別人的答案" });
  });

  it("交卷後看得到別人的文字答案和選擇題得分率，看不到自己的", async () => {
    await finishDemo(BOB, "Bob 的答案");
    await finishDemo(AMY, "Amy 的答案");
    const res = await get("/api/exercises/demo/peers");
    expect(res.status).toBe(200);
    const view = (await res.json()) as { people: { name: string; answers: unknown }[]; stats: unknown };
    expect(view.people.map((p) => [p.name, p.answers])).toEqual([["Bob", { t: { text: "Bob 的答案" } }]]);
    expect(view.stats).toEqual({ c: { count: 1, average: 1 } });
  });

  it("不存在的題目 → 404", async () => {
    expect((await get("/api/exercises/nope/peers")).status).toBe(404);
  });
});

describe("其他網址", () => {
  it("不存在的 API → 404 JSON", async () => {
    const res = await get("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "找不到" });
  });
});

describe("管理 API", () => {
  it("不是管理員 → 403", async () => {
    for (const [method, path] of [
      ["GET", "/api/admin/allowed"],
      ["POST", "/api/admin/allowed"],
      ["DELETE", "/api/admin/allowed/bob@example.com"],
      ["GET", "/api/admin/progress"],
    ] as const) {
      const res = await call(method, path, { body: method === "POST" ? { email: "x@example.com" } : undefined });
      expect(res.status, `${method} ${path}`).toBe(403);
      expect(await res.json()).toEqual({ error: "只有管理員可以使用" });
    }
  });

  it("新增白名單：記下是誰加的；重複新增回 200；格式不對 → 400", async () => {
    const res = await call("POST", "/api/admin/allowed", { token: ADMIN, body: { email: " Cat@Example.com " } });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ email: "cat@example.com", addedBy: "boss@example.com" });
    expect((await call("POST", "/api/admin/allowed", { token: ADMIN, body: { email: "cat@example.com" } })).status).toBe(200);
    expect((await call("POST", "/api/admin/allowed", { token: ADMIN, body: { email: "不是 email" } })).status).toBe(400);
    const list = (await (await get("/api/admin/allowed", ADMIN)).json()) as { email: string }[];
    expect(list.map((e) => e.email)).toEqual(["amy@example.com", "bob@example.com", "cat@example.com"]);
    expect((await get("/api/me", "good:cat@example.com:Cat")).status).toBe(200);
  });

  it("移除白名單 → 那個人馬上不能用；不在名單裡 → 404", async () => {
    const res = await call("DELETE", "/api/admin/allowed/bob@example.com", { token: ADMIN });
    expect(res.status).toBe(200);
    expect((await get("/api/me", BOB)).status).toBe(403);
    expect((await call("DELETE", "/api/admin/allowed/bob@example.com", { token: ADMIN })).status).toBe(404);
  });

  it("進度總表：每個登入過的人 × 每一題的狀態，標出是否還在白名單", async () => {
    await finishDemo(AMY);
    await get("/api/me", BOB);
    await call("DELETE", "/api/admin/allowed/bob@example.com", { token: ADMIN });
    const res = await get("/api/admin/progress", ADMIN);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      exercises: { id: string; title: string; stepCount: number }[];
      people: { name: string; email: string; allowed: boolean; isAdmin: boolean; statuses: Record<string, { state: string; score?: number }> }[];
    };
    expect(body.exercises.map((e) => e.id)).toEqual(exercises.map((e) => e.id));
    expect(body.exercises.at(-1)).toEqual({ id: "demo", title: "示範", stepCount: 2 });
    const byName = Object.fromEntries(body.people.map((p) => [p.name, p]));
    expect(Object.keys(byName)).toEqual(["Amy", "Bob", "Boss"]);
    expect(byName.Amy).toMatchObject({ email: "amy@example.com", allowed: true, isAdmin: false });
    expect(byName.Amy!.statuses.demo).toMatchObject({ state: "submitted", score: 100 });
    expect(byName.Amy!.statuses["password-strength"]).toEqual({ state: "not_started" });
    expect(byName.Bob).toMatchObject({ allowed: false });
    expect(byName.Boss).toMatchObject({ allowed: true, isAdmin: true });
  });
});

describe("備份", () => {
  it("管理員下載備份：JSON 附檔，檔名有日期", async () => {
    await finishDemo(AMY);
    const res = await get("/api/admin/backup", ADMIN);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="tdd-dojo-backup-\d{8}-\d{4}\.json"$/);
    const backup = (await res.json()) as { format: string; tables: { attempts: unknown[] } };
    expect(backup.format).toBe("tdd-dojo-backup");
    expect(backup.tables.attempts).toHaveLength(1);
  });

  it("不是管理員 → 403", async () => {
    expect((await get("/api/admin/backup")).status).toBe(403);
  });

  it("自動備份用備份密碼：對 → 200；錯或沒給 → 401", async () => {
    const backup = (token?: string) =>
      app.request("/api/backup", { headers: token ? { "x-backup-token": token } : {} });
    expect((await backup("secret-backup-token-0123456789")).status).toBe(200);
    expect((await backup("wrong")).status).toBe(401);
    expect((await backup()).status).toBe(401);
  });

  it("沒有設定備份密碼 → 自動備份的網址不存在", async () => {
    const noToken = createApp({
      exercises,
      store: createStore(testDb.db()),
      verifyToken,
      adminEmails: [],
      clientConfig: {},
      intro: "",
      uxIntro: "",
      guide: "",
      about: "",
    });
    const res = await noToken.request("/api/backup", { headers: { "x-backup-token": "" } });
    expect(res.status).toBe(404);
  });
});
