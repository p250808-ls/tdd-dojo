import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadExercises } from "../../src/engine/load.js";
import type { Exercise } from "../../src/engine/exercise.js";
import { toPublicExercise } from "../../src/engine/public.js";

const exercises = await loadExercises(join(import.meta.dirname, "../../content/exercises"));

function stepOf(exercise: Exercise, seed: number, stepId: string): Record<string, unknown> {
  const pub = toPublicExercise(exercise, seed) as { steps: Record<string, unknown>[] };
  return pub.steps.find((s) => s.id === stepId)!;
}

const passwordExercise = exercises.find((e) => e.id === "password-strength")!;

describe("toPublicExercise 拿掉答案", () => {
  it("保留題目本身的資訊", () => {
    const pub = toPublicExercise(passwordExercise, 1) as Record<string, unknown>;
    expect(pub).toMatchObject({
      id: "password-strength",
      version: passwordExercise.version,
      title: "密碼強度檢查",
      requirement: passwordExercise.requirement,
      goal: passwordExercise.goal,
      outcomes: passwordExercise.outcomes,
    });
  });

  it("文字題：保留說明和提示文字，拿掉參考答案和檢查清單", () => {
    const step = stepOf(passwordExercise, 1, "behaviors");
    expect(Object.keys(step).sort()).toEqual(["id", "placeholder", "prompt", "title", "type"]);
  });

  it("排序題：只留項目的 id 和文字，拿掉規則和參考答案", () => {
    const step = stepOf(passwordExercise, 1, "order");
    expect(Object.keys(step).sort()).toEqual(["id", "items", "prompt", "title", "type"]);
  });

  it("選擇題：選項只留 id 和文字", () => {
    const step = stepOf(passwordExercise, 1, "prompt");
    expect(step.multiple).toBe(false);
    for (const option of step.options as object[]) {
      expect(Object.keys(option).sort()).toEqual(["id", "text"]);
    }
  });

  it("審查題：保留 AI 的回覆，選項只留 id 和文字", () => {
    const step = stepOf(passwordExercise, 1, "review");
    const original = passwordExercise.steps.find((s) => s.id === "review")!;
    expect(step.ai_output).toBe(original.type === "review" ? original.ai_output : "");
    for (const option of step.options as object[]) {
      expect(Object.keys(option).sort()).toEqual(["id", "text"]);
    }
  });

  it("CLI 題：保留要貼給 Claude Code 的提示，拿掉檢查清單", () => {
    const cliExercise = exercises.find((e) => e.id === "todo-api-cli")!;
    const step = stepOf(cliExercise, 1, "cli");
    expect(Object.keys(step).sort()).toEqual(["id", "paste_label", "prompt", "starter_prompt", "title", "type"]);
  });

  it("正式的每一題：送出去的內容裡找不到任何參考答案、檢查清單或說明的文字", () => {
    for (const exercise of exercises) {
      const json = JSON.stringify(toPublicExercise(exercise, 1));
      for (const step of exercise.steps) {
        const secrets: string[] = [];
        if ("reference" in step) secrets.push(step.reference);
        if ("checklist" in step) secrets.push(...step.checklist);
        if (step.type === "order") secrets.push(...step.rules.map((r) => r.why));
        if (step.type === "choice" || step.type === "review") {
          secrets.push(...step.options.map((o) => o.why).filter((w) => w !== ""));
        }
        for (const secret of secrets) {
          expect(json, `${exercise.id}/${step.id} 洩漏了：${secret.slice(0, 30)}`).not.toContain(
            JSON.stringify(secret).slice(1, -1),
          );
        }
        expect(json).not.toContain('"correct"');
      }
    }
  });
});

describe("toPublicExercise 排序題的項目要打亂", () => {
  const ids = (seed: number) => (stepOf(passwordExercise, seed, "order").items as { id: string }[]).map((i) => i.id);
  const authored = passwordExercise.steps.find((s) => s.id === "order")!;
  const authoredIds = authored.type === "order" ? authored.items.map((i) => i.id) : [];

  it("同一個 seed → 每次順序都一樣", () => {
    expect(ids(42)).toEqual(ids(42));
  });

  it("項目一個都不少、不多", () => {
    expect([...ids(42)].sort()).toEqual([...authoredIds].sort());
  });

  it("不會照 YAML 裡的原始順序送出（避免洩漏答案）", () => {
    for (let seed = 0; seed < 50; seed++) {
      expect(ids(seed), `seed ${seed}`).not.toEqual(authoredIds);
    }
  });

  it("不同的 seed 會得到不同的順序", () => {
    const orders = new Set(Array.from({ length: 20 }, (_, seed) => ids(seed).join(",")));
    expect(orders.size).toBeGreaterThan(5);
  });
});
