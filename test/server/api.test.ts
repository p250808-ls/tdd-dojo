import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadExercises } from "../../src/engine/index.js";
import { createApp } from "../../src/server/app.js";

const exercises = await loadExercises(join(import.meta.dirname, "../../content/exercises"));
const app = createApp({ exercises });
const password = exercises.find((e) => e.id === "password-strength")!;

function post(path: string, body: unknown) {
  return app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("GET /api/health", () => {
  it("回傳 ok", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe("GET /api/exercises 題目列表", () => {
  it("依順序列出每題的摘要和步驟 id，不含步驟內容", async () => {
    const res = await app.request("/api/exercises");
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
});

describe("GET /api/exercises/:id 題目內容", () => {
  it("回傳拿掉答案的題目", async () => {
    const res = await app.request("/api/exercises/password-strength?seed=7");
    expect(res.status).toBe(200);
    const body = JSON.stringify(await res.json());
    expect(body).toContain("密碼強度檢查");
    expect(body).not.toContain('"correct"');
    expect(body).not.toContain('"reference"');
  });

  it("同一個 seed → 排序項目的順序一樣；不同 seed 可能不同", async () => {
    const orderOf = async (seed: number) => {
      const res = await app.request(`/api/exercises/password-strength?seed=${seed}`);
      const ex = (await res.json()) as { steps: { id: string; items?: { id: string }[] }[] };
      return ex.steps.find((s) => s.id === "order")!.items!.map((i) => i.id).join(",");
    };
    expect(await orderOf(3)).toBe(await orderOf(3));
    const orders = new Set(await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(orderOf)));
    expect(orders.size).toBeGreaterThan(1);
  });

  it("沒有 seed 或 seed 不是整數 → 400", async () => {
    expect((await app.request("/api/exercises/password-strength")).status).toBe(400);
    expect((await app.request("/api/exercises/password-strength?seed=abc")).status).toBe(400);
  });

  it("不存在的題目 → 404", async () => {
    expect((await app.request("/api/exercises/nope?seed=1")).status).toBe(404);
  });
});

describe("POST /api/exercises/:id/steps/:stepId/submit 交出一步", () => {
  const path = "/api/exercises/password-strength/steps/prompt/submit";

  it("判分並回傳交出後才看得到的內容", async () => {
    const res = await post(path, { version: password.version, answer: { selected: ["red-first"] } });
    expect(res.status).toBe(200);
    const feedback = (await res.json()) as { score: number; options: { id: string; why: string }[] };
    expect(feedback.score).toBe(1);
    expect(feedback.options.find((o) => o.id === "red-first")!.why).toContain("紅燈");
  });

  it("答案不合理 → 400，並說明原因", async () => {
    const res = await post(path, { version: password.version, answer: { selected: ["vague", "red-first"] } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "單選題只能選一個" });
  });

  it("少了 version 或 answer → 400", async () => {
    expect((await post(path, { answer: { selected: ["vague"] } })).status).toBe(400);
    expect((await post(path, { version: 1 })).status).toBe(400);
  });

  it("不是 JSON → 400", async () => {
    expect((await post(path, "這不是 JSON")).status).toBe(400);
  });

  it("作答途中題目改版了（version 對不上）→ 409，請使用者重新開始", async () => {
    const res = await post(path, { version: 99, answer: { selected: ["vague"] } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "題目已經更新，請重新開始這題" });
  });

  it("不存在的題目或步驟 → 404", async () => {
    const body = { version: password.version, answer: { selected: ["x"] } };
    expect((await post("/api/exercises/nope/steps/prompt/submit", body)).status).toBe(404);
    expect((await post("/api/exercises/password-strength/steps/nope/submit", body)).status).toBe(404);
  });

  it("答案超過 100 KB → 413", async () => {
    const res = await post("/api/exercises/password-strength/steps/behaviors/submit", {
      version: password.version,
      answer: { text: "很長".repeat(60_000) },
    });
    expect(res.status).toBe(413);
  });
});

describe("其他網址", () => {
  it("不存在的 API → 404 JSON", async () => {
    const res = await app.request("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "找不到" });
  });
});
