import { describe, expect, it } from "vitest";
import type { StepFeedback } from "../../src/engine/submit.js";
import {
  type ExerciseRef,
  emptyProgress,
  exerciseStatus,
  finishAttempt,
  latestAttempt,
  parseProgress,
  recordSubmission,
  replaceAttempt,
  saveDraft,
  setSelfCheck,
  startAttempt,
} from "../../src/engine/progress.js";

const ex: ExerciseRef = { id: "cart", version: 1, stepIds: ["t", "o", "c"] };
const T0 = "2026-12-03T10:00:00+08:00";
const T1 = "2026-12-03T10:30:00+08:00";

const textFeedback: StepFeedback = { score: null, reference: "參考", checklist: ["一", "二", "三"] };
const orderFeedback: StepFeedback = { score: 0.5, results: [], reference: "參考" };
const choiceFeedback: StepFeedback = { score: 1, options: [] };

function started() {
  return startAttempt(emptyProgress(), ex, { id: "a1", seed: 42, now: T0 });
}

/** 三步都交出的作答 */
function allSubmitted() {
  let p = started();
  p = recordSubmission(p, "a1", "t", { text: "答" }, textFeedback);
  p = recordSubmission(p, "a1", "o", { order: [] }, orderFeedback);
  p = recordSubmission(p, "a1", "c", { selected: [] }, choiceFeedback);
  return p;
}

describe("開始作答", () => {
  it("沒有紀錄 → 狀態是「未開始」", () => {
    expect(exerciseStatus(emptyProgress(), ex)).toEqual({ state: "not_started" });
  });

  it("開始後 → 作答中，停在第 1 步，記下 seed 和題目版本", () => {
    const p = started();
    expect(exerciseStatus(p, ex)).toEqual({ state: "in_progress", stepIndex: 0 });
    expect(latestAttempt(p, "cart")).toMatchObject({
      id: "a1",
      exerciseVersion: 1,
      seed: 42,
      status: "in_progress",
      startedAt: T0,
    });
  });

  it("已經有作答中的紀錄，不能再開一筆", () => {
    expect(() => startAttempt(started(), ex, { id: "a2", seed: 1, now: T1 })).toThrow("這題已經在作答中");
  });

  it("不會改到原本的進度物件", () => {
    const before = emptyProgress();
    startAttempt(before, ex, { id: "a1", seed: 42, now: T0 });
    expect(before).toEqual(emptyProgress());
  });
});

describe("暫存與交出", () => {
  it("暫存答案不會往下一步", () => {
    const p = saveDraft(started(), "a1", "t", { text: "寫到一半" });
    expect(latestAttempt(p, "cart")!.steps.t).toEqual({
      answer: { text: "寫到一半" },
      submitted: false,
      selfCheck: [],
    });
    expect(exerciseStatus(p, ex)).toEqual({ state: "in_progress", stepIndex: 0 });
  });

  it("交出後記下答案和回饋，往下一步", () => {
    const p = recordSubmission(started(), "a1", "t", { text: "答" }, textFeedback);
    expect(latestAttempt(p, "cart")!.steps.t).toEqual({
      answer: { text: "答" },
      submitted: true,
      feedback: textFeedback,
      selfCheck: [],
    });
    expect(exerciseStatus(p, ex)).toEqual({ state: "in_progress", stepIndex: 1 });
  });

  it("已交出的步驟不能再暫存或交出", () => {
    const p = recordSubmission(started(), "a1", "t", { text: "答" }, textFeedback);
    expect(() => saveDraft(p, "a1", "t", { text: "改" })).toThrow("這一步已經交出");
    expect(() => recordSubmission(p, "a1", "t", { text: "改" }, textFeedback)).toThrow("這一步已經交出");
  });

  it("不存在的作答 → 拒絕", () => {
    expect(() => saveDraft(started(), "nope", "t", { text: "答" })).toThrow("找不到這次作答");
  });
});

describe("自評", () => {
  it("交出後可以勾選檢查清單，存成排序過、不重複的編號", () => {
    let p = recordSubmission(started(), "a1", "t", { text: "答" }, textFeedback);
    p = setSelfCheck(p, "a1", "t", [2, 0, 2]);
    expect(latestAttempt(p, "cart")!.steps.t!.selfCheck).toEqual([0, 2]);
  });

  it("交出前不能自評", () => {
    expect(() => setSelfCheck(started(), "a1", "t", [0])).toThrow("交出後才能自評");
  });
});

describe("交卷", () => {
  it("每一步都交出後才能交卷", () => {
    const p = recordSubmission(started(), "a1", "t", { text: "答" }, textFeedback);
    expect(() => finishAttempt(p, "a1", ex, T1)).toThrow("還有步驟沒有交出");
  });

  it("交卷：總分只算計分步驟（0.5 和 1 → 75），記下時間", () => {
    const p = finishAttempt(allSubmitted(), "a1", ex, T1);
    expect(latestAttempt(p, "cart")).toMatchObject({ status: "submitted", score: 75, submittedAt: T1 });
    expect(exerciseStatus(p, ex)).toEqual({ state: "submitted", score: 75, submittedAt: T1 });
  });

  it("交卷後還是可以補勾自評", () => {
    let p = finishAttempt(allSubmitted(), "a1", ex, T1);
    p = setSelfCheck(p, "a1", "t", [1]);
    expect(latestAttempt(p, "cart")!.steps.t!.selfCheck).toEqual([1]);
  });

  it("交卷後可以重新開始：新的一筆變成最新的，舊的保留", () => {
    let p = finishAttempt(allSubmitted(), "a1", ex, T1);
    p = startAttempt(p, ex, { id: "a2", seed: 7, now: T1 });
    expect(latestAttempt(p, "cart")!.id).toBe("a2");
    expect(p.attempts.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(exerciseStatus(p, ex)).toEqual({ state: "in_progress", stepIndex: 0 });
  });
});

describe("題目改版", () => {
  it("作答中的紀錄是舊版題目 → 狀態是「題目已更新」", () => {
    const p = started();
    expect(exerciseStatus(p, { ...ex, version: 2 })).toEqual({ state: "outdated" });
  });

  it("舊版的作答中紀錄，可以直接重新開始", () => {
    const p = startAttempt(started(), { ...ex, version: 2 }, { id: "a2", seed: 1, now: T1 });
    expect(latestAttempt(p, "cart")).toMatchObject({ id: "a2", exerciseVersion: 2 });
  });

  it("已交卷的舊版紀錄照常顯示分數", () => {
    const p = finishAttempt(allSubmitted(), "a1", ex, T1);
    expect(exerciseStatus(p, { ...ex, version: 2 })).toMatchObject({ state: "submitted" });
  });
});

describe("從 localStorage 讀回來", () => {
  it("存進去再讀出來 → 一樣", () => {
    const p = allSubmitted();
    expect(parseProgress(JSON.stringify(p))).toEqual(p);
  });

  it.each([
    ["沒有資料", null],
    ["不是 JSON", "{壞掉"],
    ["格式不對", JSON.stringify({ version: 99 })],
  ])("%s → 空的進度，不會讓網頁壞掉", (_name, raw) => {
    expect(parseProgress(raw)).toEqual(emptyProgress());
  });
});

describe("replaceAttempt 用伺服器回傳的作答更新進度", () => {
  const base = { exerciseId: "demo", exerciseVersion: 1, seed: 1, status: "in_progress" as const, startedAt: T1, steps: {} };

  it("同 id 的換掉，位置不變", () => {
    const p = { version: 1 as const, attempts: [{ ...base, id: "a1" }, { ...base, id: "a2" }] };
    const next = replaceAttempt(p, { ...base, id: "a1", status: "submitted" });
    expect(next.attempts.map((a) => [a.id, a.status])).toEqual([["a1", "submitted"], ["a2", "in_progress"]]);
  });

  it("新的加在最後；同一題其他作答中的紀錄拿掉（伺服器已經作廢）", () => {
    const p = { version: 1 as const, attempts: [{ ...base, id: "a1" }, { ...base, id: "a2", exerciseId: "other" }] };
    const next = replaceAttempt(p, { ...base, id: "a3", exerciseVersion: 2 });
    expect(next.attempts.map((a) => a.id)).toEqual(["a2", "a3"]);
  });
});
