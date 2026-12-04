import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ExerciseError } from "../../src/engine/exercise.js";
import { loadExercises } from "../../src/engine/load.js";

function yamlFor(id: string, title = "標題"): string {
  return `id: ${id}
version: 1
title: ${title}
level: 1
minutes: 10
skills: [拆需求]
summary: 一句話
requirement: 需求
goal: 目的
outcomes: [目標]
steps:
  - id: t
    type: text
    title: 文字
    prompt: 說明
    reference: 參考
    checklist: [檢查]
`;
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "tdd-dojo-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function problemsOf(promise: Promise<unknown>): Promise<string[]> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ExerciseError) return error.problems;
    throw error;
  }
  throw new Error("預期讀取失敗，但成功了");
}

describe("loadExercises 讀取題目資料夾", () => {
  it("依檔名順序回傳題目", async () => {
    await writeFile(join(dir, "02-second.yaml"), yamlFor("second"));
    await writeFile(join(dir, "01-first.yaml"), yamlFor("first"));
    const exercises = await loadExercises(dir);
    expect(exercises.map((e) => e.id)).toEqual(["first", "second"]);
  });

  it("只讀 .yaml 檔", async () => {
    await writeFile(join(dir, "01-first.yaml"), yamlFor("first"));
    await writeFile(join(dir, "README.md"), "# 說明");
    expect(await loadExercises(dir)).toHaveLength(1);
  });

  it("格式錯誤的問題會標出檔名", async () => {
    await writeFile(join(dir, "01-first.yaml"), yamlFor("first").replace("level: 1", "level: 9"));
    const problems = await problemsOf(loadExercises(dir));
    expect(problems).toContainEqual(expect.stringMatching(/^01-first\.yaml：level/));
  });

  it("YAML 本身寫壞 → 標出檔名", async () => {
    await writeFile(join(dir, "01-first.yaml"), "id: [沒關起來");
    const problems = await problemsOf(loadExercises(dir));
    expect(problems).toContainEqual(expect.stringMatching(/^01-first\.yaml：YAML 解析失敗/));
  });

  it("檔名不是 NN-<id>.yaml → 拒絕", async () => {
    await writeFile(join(dir, "01-wrong-name.yaml"), yamlFor("first"));
    const problems = await problemsOf(loadExercises(dir));
    expect(problems).toContain("01-wrong-name.yaml：檔名應該是 NN-first.yaml");
  });

  it("兩個檔案的題目 id 一樣 → 拒絕", async () => {
    await writeFile(join(dir, "01-same.yaml"), yamlFor("same"));
    await writeFile(join(dir, "02-same.yaml"), yamlFor("same"));
    const problems = await problemsOf(loadExercises(dir));
    expect(problems).toContain("02-same.yaml：題目 id 和 01-same.yaml 重複：same");
  });

  it("多個檔案有問題 → 全部列出", async () => {
    await writeFile(join(dir, "01-a.yaml"), yamlFor("a").replace("level: 1", "level: 9"));
    await writeFile(join(dir, "02-b.yaml"), yamlFor("b").replace("minutes: 10", "minutes: 0"));
    const problems = await problemsOf(loadExercises(dir));
    expect(problems.some((p) => p.startsWith("01-a.yaml"))).toBe(true);
    expect(problems.some((p) => p.startsWith("02-b.yaml"))).toBe(true);
  });

  it("資料夾裡沒有題目 → 拒絕", async () => {
    const problems = await problemsOf(loadExercises(dir));
    expect(problems).toContain("找不到任何題目（*.yaml）");
  });
});

describe("正式題目 content/exercises", () => {
  it("全部通過格式驗證", async () => {
    const exercises = await loadExercises(join(import.meta.dirname, "../../content/exercises"));
    expect(exercises.map((e) => e.id)).toEqual([
      "password-strength",
      "cart-discount",
      "library-fine",
      "room-booking",
      "todo-api-cli",
      "signup-limit-bug",
      "legacy-shipping",
      "rain-reminder",
      "points-rule-change",
      "leave-walkthrough",
      "leave-flow",
      "leave-build-order",
      "leave-states",
      "leave-what-to-test",
      "leave-review-screen",
    ]);
  });

  it("「完整走一遍」自成「先看全貌」單元；請假系統其他 5 題屬於「從畫面到測試」；其他屬於 TDD 基礎", async () => {
    const exercises = await loadExercises(join(import.meta.dirname, "../../content/exercises"));
    const ux = exercises.filter((e) => e.unit === "ux").map((e) => e.id);
    expect(exercises.filter((e) => e.unit === "start").map((e) => e.id)).toEqual(["leave-walkthrough"]);
    expect(ux).toEqual(["leave-flow", "leave-build-order", "leave-states", "leave-what-to-test", "leave-review-screen"]);
    expect(exercises.filter((e) => e.unit === undefined)).toHaveLength(9);
  });

  it("完整走一遍的引導題：每個階段都走到，而且照流程圖的順序", async () => {
    const exercises = await loadExercises(join(import.meta.dirname, "../../content/exercises"));
    const walk = exercises.find((e) => e.id === "leave-walkthrough")!;
    const stages = walk.steps.map((s) => s.stage).filter((s) => s !== undefined);
    expect([...new Set(stages)]).toEqual(["discovery", "flow", "wireframe", "acceptance", "logic", "ui", "polish"]);
  });

  it("TDD 基礎的題目都標在「資料結構＋API＋商業邏輯」", async () => {
    const exercises = await loadExercises(join(import.meta.dirname, "../../content/exercises"));
    expect(exercises.filter((e) => e.unit === undefined).every((e) => e.stage === "logic")).toBe(true);
  });
});
