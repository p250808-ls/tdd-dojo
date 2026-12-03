import { describe, expect, it } from "vitest";
import { parseExercise } from "../../src/engine/exercise.js";
import type { Attempt } from "../../src/engine/progress.js";
import { peerView } from "../../src/server/peers.js";

const exercise = parseExercise({
  id: "demo",
  version: 1,
  title: "示範",
  level: 1,
  minutes: 10,
  skills: ["拆需求"],
  summary: "摘要",
  requirement: "需求",
  goal: "目的",
  outcomes: ["目標"],
  steps: [
    { id: "t", type: "text", title: "文字", prompt: "說明", reference: "參考", checklist: ["一"] },
    { id: "c", type: "choice", title: "選擇", prompt: "說明", options: [
      { id: "a", text: "A", correct: true, why: "" },
      { id: "b", text: "B", correct: false, why: "" },
    ] },
    { id: "o", type: "order", title: "排序", prompt: "說明", reference: "參考",
      items: [{ id: "x", text: "X" }, { id: "y", text: "Y" }],
      rules: [{ before: "x", after: "y", why: "因為" }] },
  ],
});

function attempt(answers: Record<string, { answer: unknown; score: number | null }>, score: number): Attempt {
  const steps: Attempt["steps"] = {};
  for (const [id, a] of Object.entries(answers)) {
    steps[id] = { answer: a.answer, submitted: true, selfCheck: [], feedback: { score: a.score, checklist: [] } as never };
  }
  return { id: "1", exerciseId: "demo", exerciseVersion: 1, seed: 1, status: "submitted", startedAt: "2026-12-01T00:00:00.000Z", submittedAt: "2026-12-02T00:00:00.000Z", score, steps };
}

describe("peerView 別人的答案", () => {
  it("文字、排序題列出每個人的答案；選擇題只給整體得分率", () => {
    const view = peerView(exercise, [
      { name: "Bob", attempt: attempt({ t: { answer: { text: "Bob 寫的" }, score: null }, c: { answer: { selected: ["a"] }, score: 1 }, o: { answer: { order: ["x", "y"] }, score: 1 } }, 100) },
      { name: "Cat", attempt: attempt({ t: { answer: { text: "Cat 寫的" }, score: null }, c: { answer: { selected: ["b"] }, score: 0 }, o: { answer: { order: ["y", "x"] }, score: 0 } }, 0) },
    ]);
    expect(view.people).toEqual([
      { name: "Bob", submittedAt: "2026-12-02T00:00:00.000Z", score: 100, answers: { t: { text: "Bob 寫的" }, o: { order: ["x", "y"] } } },
      { name: "Cat", submittedAt: "2026-12-02T00:00:00.000Z", score: 0, answers: { t: { text: "Cat 寫的" }, o: { order: ["y", "x"] } } },
    ]);
    expect(view.stats).toEqual({ c: { count: 2, average: 0.5 } });
    expect(JSON.stringify(view)).not.toContain('"selected"');
  });

  it("沒有人交卷 → 空的", () => {
    expect(peerView(exercise, [])).toEqual({ people: [], stats: { c: { count: 0, average: null } } });
  });
});
