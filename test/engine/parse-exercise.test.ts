import { describe, expect, it } from "vitest";
import { ExerciseError, parseExercise } from "../../src/engine/exercise.js";

/** 一題最小但合法的題目，每個測試只改其中一處 */
function validExercise() {
  return {
    id: "sample",
    version: 1,
    title: "範例",
    level: 1,
    minutes: 10,
    skills: ["拆需求"],
    summary: "一句話",
    requirement: "需求內容",
    goal: "訓練目的",
    outcomes: ["目標一"],
    steps: [
      {
        id: "t",
        type: "text",
        title: "文字",
        prompt: "說明",
        reference: "參考答案",
        checklist: ["檢查一"],
      },
      {
        id: "o",
        type: "order",
        title: "排序",
        prompt: "說明",
        items: [
          { id: "a", text: "A" },
          { id: "b", text: "B" },
        ],
        rules: [{ before: "a", after: "b", why: "因為" }],
        reference: "參考",
      },
      {
        id: "c",
        type: "choice",
        multiple: false,
        title: "選擇",
        prompt: "說明",
        options: [
          { id: "x", text: "X", correct: true, why: "對" },
          { id: "y", text: "Y", correct: false, why: "錯" },
        ],
      },
      {
        id: "r",
        type: "review",
        title: "審查",
        prompt: "說明",
        ai_output: "AI 的回覆",
        options: [
          { id: "p", text: "P", correct: true, why: "對" },
          { id: "q", text: "Q", correct: false, why: "錯" },
        ],
      },
      {
        id: "l",
        type: "cli",
        title: "CLI",
        prompt: "說明",
        starter_prompt: "提示",
        paste_label: "貼上",
        checklist: ["檢查一"],
      },
    ],
  };
}

/** 取得驗證失敗時的問題清單 */
function problemsOf(data: unknown): string[] {
  try {
    parseExercise(data);
  } catch (error) {
    if (error instanceof ExerciseError) return error.problems;
    throw error;
  }
  throw new Error("預期驗證失敗，但通過了");
}

describe("parseExercise 合法的題目", () => {
  it("合法的題目 → 通過，內容不變", () => {
    const data = validExercise();
    expect(parseExercise(data)).toEqual(data);
  });

  it("選填的 cli 和 placeholder 可以有", () => {
    const data = { ...validExercise(), cli: true };
    (data.steps[0] as Record<string, unknown>).placeholder = "提示文字";
    expect(() => parseExercise(data)).not.toThrow();
  });
});

describe("parseExercise 欄位錯誤", () => {
  it("少了 title → 指出是哪個欄位", () => {
    const { title: _omit, ...data } = validExercise();
    expect(problemsOf(data)).toContainEqual(expect.stringContaining("title"));
  });

  it("每題都要寫訓練目的（goal）和完成目標（outcomes，至少一項）", () => {
    const { goal: _goal, ...noGoal } = validExercise();
    expect(problemsOf(noGoal)).toContainEqual(expect.stringContaining("goal"));
    expect(problemsOf({ ...validExercise(), outcomes: [] })).toContainEqual(expect.stringContaining("outcomes"));
  });

  it("欄位名稱打錯（多出不認得的欄位）→ 拒絕", () => {
    const data = { ...validExercise(), sumary: "打錯字" };
    expect(problemsOf(data)).toContainEqual(expect.stringContaining("sumary"));
  });

  it("步驟裡的欄位名稱打錯 → 拒絕", () => {
    const data = validExercise();
    (data.steps[0] as Record<string, unknown>).refrence = "打錯字";
    expect(problemsOf(data)).toContainEqual(expect.stringContaining("refrence"));
  });

  it("不認得的步驟種類 → 拒絕", () => {
    const data = validExercise();
    data.steps[0]!.type = "essay";
    expect(problemsOf(data).length).toBeGreaterThan(0);
  });

  it("題目 id 只能用小寫英文、數字和連字號", () => {
    const data = { ...validExercise(), id: "Password Strength" };
    expect(problemsOf(data)).toContainEqual(expect.stringContaining("id"));
  });

  it("level 只能是 1～3", () => {
    const data = { ...validExercise(), level: 4 };
    expect(problemsOf(data)).toContainEqual(expect.stringContaining("level"));
  });

  it("沒有任何步驟 → 拒絕", () => {
    const data = { ...validExercise(), steps: [] };
    expect(problemsOf(data)).toContainEqual(expect.stringContaining("steps"));
  });
});

describe("parseExercise 內容之間的關係", () => {
  it("步驟 id 重複 → 拒絕", () => {
    const data = validExercise();
    data.steps[1]!.id = "t";
    expect(problemsOf(data)).toContain("步驟 id 重複：t");
  });

  it("排序題的規則指到不存在的項目 → 拒絕", () => {
    const data = validExercise();
    const order = data.steps[1] as { rules: { before: string; after: string; why: string }[] };
    order.rules.push({ before: "a", after: "zzz", why: "打錯" });
    expect(problemsOf(data)).toContain("步驟 o：規則指到不存在的項目 zzz");
  });

  it("排序題沒有規則 → 拒絕", () => {
    const data = validExercise();
    (data.steps[1] as { rules: unknown[] }).rules = [];
    expect(problemsOf(data)).toContainEqual(expect.stringContaining("rules"));
  });

  it("排序題的項目 id 重複 → 拒絕", () => {
    const data = validExercise();
    (data.steps[1] as { items: { id: string; text: string }[] }).items.push({ id: "a", text: "重複" });
    expect(problemsOf(data)).toContain("步驟 o：項目 id 重複：a");
  });

  it("選項 id 重複 → 拒絕", () => {
    const data = validExercise();
    (data.steps[3] as { options: unknown[] }).options.push({ id: "p", text: "重複", correct: false, why: "" });
    expect(problemsOf(data)).toContain("步驟 r：選項 id 重複：p");
  });

  it("單選題有兩個正確答案 → 拒絕", () => {
    const data = validExercise();
    (data.steps[2] as { options: { correct: boolean }[] }).options[1]!.correct = true;
    expect(problemsOf(data)).toContain("步驟 c：單選題必須剛好有一個正確選項");
  });

  it("複選或審查題沒有任何正確選項 → 拒絕", () => {
    const data = validExercise();
    (data.steps[3] as { options: { correct: boolean }[] }).options[0]!.correct = false;
    expect(problemsOf(data)).toContain("步驟 r：至少要有一個正確選項");
  });

  it("一次列出所有問題，而不是只講第一個", () => {
    const data = validExercise();
    data.steps[1]!.id = "t";
    (data.steps[2] as { options: { correct: boolean }[] }).options[1]!.correct = true;
    expect(problemsOf(data)).toEqual(
      expect.arrayContaining(["步驟 id 重複：t", "步驟 c：單選題必須剛好有一個正確選項"]),
    );
  });
});

describe("單元（unit）", () => {
  it("沒寫單元 → 屬於 TDD 基礎（欄位不出現）", () => {
    expect(parseExercise(validExercise()).unit).toBeUndefined();
  });

  it("可以標成「從畫面到測試」（ux）", () => {
    expect(parseExercise({ ...validExercise(), unit: "ux" }).unit).toBe("ux");
  });

  it("可以標成「先看全貌」（start）", () => {
    expect(parseExercise({ ...validExercise(), unit: "start" }).unit).toBe("start");
  });

  it("不認得的單元 → 格式錯誤", () => {
    expect(() => parseExercise({ ...validExercise(), unit: "design" })).toThrow(ExerciseError);
  });
});
