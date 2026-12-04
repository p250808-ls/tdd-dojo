import { describe, expect, it } from "vitest";
import { parseExercise } from "../../src/engine/exercise.js";
import { toPublicExercise } from "../../src/engine/public.js";
import { STAGES, stageMap } from "../../src/engine/stages.js";

describe("開發流程的 7 個階段", () => {
  it("照順序：需求探索 → 使用者流程 → 線框圖 → 驗收條件 → 資料與邏輯 → 前端畫面 → 視覺美化", () => {
    expect(STAGES.map((s) => s.id)).toEqual(["discovery", "flow", "wireframe", "acceptance", "logic", "ui", "polish"]);
    expect(STAGES.map((s) => s.title)).toEqual([
      "需求探索",
      "使用者流程",
      "線框圖",
      "驗收條件",
      "資料結構＋API＋商業邏輯",
      "前端畫面",
      "視覺美化",
    ]);
  });

  it("每個階段標出適不適合 TDD", () => {
    const fit = Object.fromEntries(STAGES.map((s) => [s.id, s.tdd]));
    expect(fit).toEqual({
      discovery: "none",
      flow: "none",
      wireframe: "none",
      acceptance: "bridge",
      logic: "best",
      ui: "partial",
      polish: "rarely",
    });
  });

  it("前三個階段屬於 UX 階段", () => {
    expect(STAGES.filter((s) => s.ux).map((s) => s.id)).toEqual(["discovery", "flow", "wireframe"]);
  });
});

describe("stageMap 流程圖上每個階段的狀態", () => {
  it("目前的階段之前是做過的、之後是還沒到的", () => {
    expect(stageMap("acceptance").map((s) => [s.id, s.state])).toEqual([
      ["discovery", "done"],
      ["flow", "done"],
      ["wireframe", "done"],
      ["acceptance", "current"],
      ["logic", "todo"],
      ["ui", "todo"],
      ["polish", "todo"],
    ]);
  });

  it("沒有指定階段 → 全部是還沒到的", () => {
    expect(stageMap(undefined).every((s) => s.state === "todo")).toBe(true);
  });
});

const base = {
  id: "sample",
  version: 1,
  title: "範例",
  level: 1,
  minutes: 10,
  skills: ["拆需求"],
  summary: "一句話",
  requirement: "需求",
  goal: "目的",
  outcomes: ["目標"],
};
const textStep = { id: "t", type: "text", title: "文字", prompt: "說明", reference: "參考", checklist: ["一"] };

describe("題目可以標階段", () => {
  it("步驟可以標自己的階段，送到瀏覽器時保留", () => {
    const exercise = parseExercise({ ...base, steps: [{ ...textStep, stage: "flow" }] });
    expect(exercise.steps[0]!.stage).toBe("flow");
    expect(toPublicExercise(exercise, 1).steps[0]).toMatchObject({ stage: "flow" });
  });

  it("整題可以標一個階段（例如 TDD 基礎的題目都在「資料與邏輯」）", () => {
    const exercise = parseExercise({ ...base, stage: "logic", steps: [textStep] });
    expect(toPublicExercise(exercise, 1)).toMatchObject({ stage: "logic" });
  });

  it("沒標階段的步驟，送到瀏覽器時不會多出 stage", () => {
    const exercise = parseExercise({ ...base, stage: "logic", steps: [textStep] });
    expect(Object.keys(toPublicExercise(exercise, 1).steps[0]!)).not.toContain("stage");
  });

  it("不認得的階段 → 格式錯誤", () => {
    expect(() => parseExercise({ ...base, steps: [{ ...textStep, stage: "deploy" }] })).toThrow();
    expect(() => parseExercise({ ...base, stage: "deploy", steps: [textStep] })).toThrow();
  });
});
