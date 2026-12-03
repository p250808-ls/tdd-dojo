import { describe, expect, it } from "vitest";
import {
  type ExerciseRef,
  ProgressError,
  finishAttempt,
  recordSubmission,
  saveDraft,
  setSelfCheck,
} from "../../src/engine/progress.js";
import type { StepFeedback } from "../../src/engine/submit.js";
import { NotFoundError, createStore } from "../../src/server/store.js";
import { useTestDb } from "../helpers/db.js";

const testDb = useTestDb();
const store = () => createStore(testDb.db());

const ex: ExerciseRef = { id: "demo", version: 2, stepIds: ["t", "c"] };
const textFeedback: StepFeedback = { score: null, reference: "參考", checklist: ["一", "二"] };
const choiceFeedback: StepFeedback = { score: 0.5, options: [] };

const amy = { uid: "u-amy", email: "amy@example.com", name: "Amy" };
const bob = { uid: "u-bob", email: "bob@example.com", name: "Bob" };
const cat = { uid: "u-cat", email: "cat@example.com", name: "Cat" };

/** 從開始到交卷做完一次（已在作答中就接著做） */
async function finishOnce(userId: string, version = ex.version) {
  const s = store();
  const ref = { ...ex, version };
  const current = (await s.progress(userId)).attempts.find((x) => x.status === "in_progress" && x.exerciseVersion === version);
  const a = current ?? (await s.start(userId, ref, 7));
  await s.change(userId, a.id, (p) => recordSubmission(p, a.id, "t", { text: `${userId} 的答案` }, textFeedback));
  await s.change(userId, a.id, (p) => recordSubmission(p, a.id, "c", { selected: ["x"] }, choiceFeedback));
  return s.change(userId, a.id, (p) => finishAttempt(p, a.id, ref, "2026-12-03T10:00:00.000Z"));
}

describe("白名單", () => {
  it("名單裡的 Email 才算開通，不分大小寫", async () => {
    await testDb.db().insertInto("allowed_emails").values({ email: "amy@example.com", added_by: "test" }).execute();
    expect(await store().isAllowed("amy@example.com")).toBe(true);
    expect(await store().isAllowed("AMY@example.com")).toBe(true);
    expect(await store().isAllowed("bob@example.com")).toBe(false);
  });
});

describe("登入", () => {
  it("第一次登入建立使用者；之後登入更新名稱，id 不變", async () => {
    const id = await store().login(amy);
    expect(await store().login({ ...amy, name: "Amy 王" })).toBe(id);
    const row = await testDb.db().selectFrom("users").selectAll().executeTakeFirstOrThrow();
    expect(row).toMatchObject({ email: "amy@example.com", display_name: "Amy 王" });
  });
});

describe("作答紀錄", () => {
  it("開始作答 → 進度裡有這筆，記下版本和 seed", async () => {
    const userId = await store().login(amy);
    const a = await store().start(userId, ex, 42);
    const progress = await store().progress(userId);
    expect(progress.attempts).toEqual([
      expect.objectContaining({ id: a.id, exerciseId: "demo", exerciseVersion: 2, seed: 42, status: "in_progress", steps: {} }),
    ]);
    expect(new Date(a.startedAt).toISOString()).toBe(a.startedAt);
  });

  it("同一版已在作答中 → 不能再開始", async () => {
    const userId = await store().login(amy);
    await store().start(userId, ex, 1);
    await expect(store().start(userId, ex, 2)).rejects.toThrow(ProgressError);
  });

  it("題目改版後重新開始 → 舊的作答中紀錄作廢，不再出現在進度裡", async () => {
    const userId = await store().login(amy);
    await store().start(userId, { ...ex, version: 1 }, 1);
    const b = await store().start(userId, ex, 2);
    expect((await store().progress(userId)).attempts.map((a) => a.id)).toEqual([b.id]);
  });

  it("暫存、交出、自評、交卷都存進資料庫", async () => {
    const userId = await store().login(amy);
    const s = store();
    const a = await s.start(userId, ex, 1);
    await s.change(userId, a.id, (p) => saveDraft(p, a.id, "t", { text: "草稿" }));
    expect((await s.progress(userId)).attempts[0]!.steps.t).toEqual({ answer: { text: "草稿" }, submitted: false, selfCheck: [] });

    await s.change(userId, a.id, (p) => recordSubmission(p, a.id, "t", { text: "定稿" }, textFeedback));
    await s.change(userId, a.id, (p) => setSelfCheck(p, a.id, "t", [1, 0]));
    await s.change(userId, a.id, (p) => recordSubmission(p, a.id, "c", { selected: ["x"] }, choiceFeedback));
    const done = await s.change(userId, a.id, (p) => finishAttempt(p, a.id, ex, "2026-12-03T10:00:00.000Z"));

    expect(done).toMatchObject({ status: "submitted", score: 50, submittedAt: "2026-12-03T10:00:00.000Z" });
    const saved = (await s.progress(userId)).attempts[0]!;
    expect(saved).toEqual(done);
    expect(saved.steps.t).toEqual({ answer: { text: "定稿" }, submitted: true, feedback: textFeedback, selfCheck: [0, 1] });
    const row = await testDb.db().selectFrom("step_answers").select("score").where("step_id", "=", "c").executeTakeFirstOrThrow();
    expect(Number(row.score)).toBe(0.5);
  });

  it("違反作答規則 → 丟出錯誤，資料不變", async () => {
    const userId = await store().login(amy);
    const s = store();
    const a = await s.start(userId, ex, 1);
    await s.change(userId, a.id, (p) => recordSubmission(p, a.id, "t", { text: "定稿" }, textFeedback));
    await expect(s.change(userId, a.id, (p) => saveDraft(p, a.id, "t", { text: "偷改" }))).rejects.toThrow("這一步已經交出");
    expect((await s.progress(userId)).attempts[0]!.steps.t!.answer).toEqual({ text: "定稿" });
  });

  it("不能動別人的作答 → NotFoundError", async () => {
    const amyId = await store().login(amy);
    const bobId = await store().login(bob);
    const a = await store().start(amyId, ex, 1);
    await expect(store().change(bobId, a.id, (p) => saveDraft(p, a.id, "t", { text: "x" }))).rejects.toThrow(NotFoundError);
    await expect(store().change(bobId, "999", (p) => p)).rejects.toThrow(NotFoundError);
  });
});

describe("看別人的答案", () => {
  it("hasSubmitted：這題至少交卷過一次才算", async () => {
    const amyId = await store().login(amy);
    expect(await store().hasSubmitted(amyId, "demo")).toBe(false);
    await store().start(amyId, ex, 1);
    expect(await store().hasSubmitted(amyId, "demo")).toBe(false);
    await finishOnce(amyId);
    expect(await store().hasSubmitted(amyId, "demo")).toBe(true);
  });

  it("peers：其他人在這一版最新一次交卷的作答，附上名稱；不含自己、作答中、舊版", async () => {
    const amyId = await store().login(amy);
    const bobId = await store().login(bob);
    const catId = await store().login(cat);
    await finishOnce(amyId);
    await finishOnce(bobId, 1);
    await finishOnce(bobId);
    const bobLatest = await finishOnce(bobId);
    await store().start(catId, ex, 3);

    const peers = await store().peers(amyId, ex);
    expect(peers).toEqual([{ name: "Bob", attempt: bobLatest }]);
  });
});

describe("管理：白名單", () => {
  it("新增（存小寫、重複新增不出錯）、列出（依加入順序）、移除", async () => {
    const s = store();
    expect(await s.allow("Amy@Example.com", "boss@example.com")).toBe(true);
    expect(await s.allow("amy@example.com", "boss@example.com")).toBe(false);
    await s.allow("bob@example.com", "boss@example.com");
    const list = await s.allowedEmails();
    expect(list.map((e) => [e.email, e.addedBy])).toEqual([
      ["amy@example.com", "boss@example.com"],
      ["bob@example.com", "boss@example.com"],
    ]);
    expect(new Date(list[0]!.createdAt).toISOString()).toBe(list[0]!.createdAt);
    expect(await s.disallow("AMY@example.com")).toBe(true);
    expect(await s.disallow("amy@example.com")).toBe(false);
    expect(await s.isAllowed("amy@example.com")).toBe(false);
  });
});

describe("管理：每個人的進度", () => {
  it("列出登入過的人（依名稱）和各自的作答紀錄", async () => {
    const bobId = await store().login(bob);
    const amyId = await store().login(amy);
    await finishOnce(amyId);
    const everyone = await store().everyone();
    expect(everyone.map((u) => [u.name, u.email, u.progress.attempts.length])).toEqual([
      ["Amy", "amy@example.com", 1],
      ["Bob", "bob@example.com", 0],
    ]);
    expect(everyone[0]!.progress.attempts[0]!.status).toBe("submitted");
    expect(new Date(everyone[1]!.lastLoginAt).toISOString()).toBe(everyone[1]!.lastLoginAt);
    expect(bobId).not.toBe(amyId);
  });
});

describe("備份：匯出與還原", () => {
  it("匯出全部資料表；還原到空的資料庫後，內容一模一樣", async () => {
    const s = store();
    await s.allow("amy@example.com", "boss@example.com");
    const amyId = await s.login(amy);
    await finishOnce(amyId);
    await s.start(amyId, { ...ex, id: "other" }, 9);

    const backup = await s.exportAll();
    expect(backup.format).toBe("tdd-dojo-backup");
    expect(backup.version).toBe(1);
    expect(backup.tables.users).toHaveLength(1);
    expect(backup.tables.attempts).toHaveLength(2);
    expect(backup.tables.step_answers).toHaveLength(2);
    const json = JSON.parse(JSON.stringify(backup));

    await testDb.db().deleteFrom("step_answers").execute();
    await testDb.db().deleteFrom("attempts").execute();
    await testDb.db().deleteFrom("users").execute();
    await testDb.db().deleteFrom("allowed_emails").execute();

    await s.importAll(json);
    const again = await s.exportAll();
    expect(again.tables).toEqual(backup.tables);
    expect(await s.progress(amyId)).toEqual(await s.progress(amyId));
    expect((await s.progress(amyId)).attempts.map((a) => a.status)).toEqual(["submitted", "in_progress"]);
  });

  it("還原後新增資料，id 不會和還原的資料撞號", async () => {
    const s = store();
    const amyId = await s.login(amy);
    await s.start(amyId, ex, 1);
    const backup = JSON.parse(JSON.stringify(await s.exportAll()));
    await testDb.db().deleteFrom("attempts").execute();
    await testDb.db().deleteFrom("users").execute();
    await s.importAll(backup);
    const bobId = await s.login(bob);
    expect(Number(bobId)).toBeGreaterThan(Number(amyId));
    const b = await s.start(bobId, ex, 2);
    expect(b.id).not.toBe(backup.tables.attempts[0].id);
  });

  it("資料庫不是空的 → 拒絕還原，不動任何資料", async () => {
    const s = store();
    await s.login(amy);
    const backup = JSON.parse(JSON.stringify(await s.exportAll()));
    await expect(s.importAll(backup)).rejects.toThrow("資料庫不是空的");
  });

  it("不是備份檔 → 拒絕", async () => {
    await expect(store().importAll({ hello: 1 })).rejects.toThrow("不是 tdd-dojo 的備份檔");
  });
});
