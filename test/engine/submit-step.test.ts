import { describe, expect, it } from "vitest";
import type { Step } from "../../src/engine/exercise.js";
import { submitStep } from "../../src/engine/submit.js";
import { AnswerError } from "../../src/engine/answer-error.js";

const textStep: Step = {
  id: "t",
  type: "text",
  title: "文字",
  prompt: "說明",
  reference: "參考答案",
  checklist: ["檢查一", "檢查二"],
};

const orderStep: Step = {
  id: "o",
  type: "order",
  title: "排序",
  prompt: "說明",
  items: [
    { id: "a", text: "A" },
    { id: "b", text: "B" },
  ],
  rules: [{ before: "a", after: "b", why: "A 比較簡單" }],
  reference: "參考順序",
};

const choiceStep: Step = {
  id: "c",
  type: "choice",
  multiple: false,
  title: "選擇",
  prompt: "說明",
  options: [
    { id: "x", text: "X", correct: true, why: "因為對" },
    { id: "y", text: "Y", correct: false, why: "因為錯" },
  ],
};

const reviewStep: Step = {
  id: "r",
  type: "review",
  title: "審查",
  prompt: "說明",
  ai_output: "AI 的回覆",
  options: [
    { id: "p", text: "P", correct: true, why: "抓到了" },
    { id: "q", text: "Q", correct: false, why: "這不是問題" },
  ],
};

const cliStep: Step = {
  id: "l",
  type: "cli",
  title: "CLI",
  prompt: "說明",
  starter_prompt: "提示",
  paste_label: "貼上",
  checklist: ["有看到紅燈"],
};

describe("submitStep 文字題", () => {
  it("不計分，回傳參考答案和檢查清單", () => {
    expect(submitStep(textStep, { text: "我的答案" })).toEqual({
      score: null,
      reference: "參考答案",
      checklist: ["檢查一", "檢查二"],
    });
  });

  it("答案是空白 → 拒絕", () => {
    expect(() => submitStep(textStep, { text: "   " })).toThrow("答案格式不正確");
  });
});

describe("submitStep 排序題", () => {
  it("判分，並逐條回報規則和說明", () => {
    expect(submitStep(orderStep, { order: ["b", "a"] })).toEqual({
      score: 0,
      results: [{ before: "a", after: "b", ok: false, why: "A 比較簡單" }],
      reference: "參考順序",
    });
  });

  it("答案少了項目 → 拒絕", () => {
    expect(() => submitStep(orderStep, { order: ["a"] })).toThrow("答案必須剛好包含每個項目一次");
  });
});

describe("submitStep 選擇題與審查題", () => {
  it("選擇題：判分，並公布每個選項的對錯、說明和是否被選", () => {
    expect(submitStep(choiceStep, { selected: ["y"] })).toEqual({
      score: 0,
      options: [
        { id: "x", correct: true, why: "因為對", selected: false },
        { id: "y", correct: false, why: "因為錯", selected: true },
      ],
    });
  });

  it("審查題：當作複選判分", () => {
    expect(submitStep(reviewStep, { selected: ["p"] })).toMatchObject({ score: 1 });
  });

  it("審查題可以什麼都不勾（得 0 分）", () => {
    expect(submitStep(reviewStep, { selected: [] })).toMatchObject({ score: 0 });
  });
});

describe("submitStep CLI 題", () => {
  it("不計分，回傳檢查清單", () => {
    expect(submitStep(cliStep, { pasted: "AI 的輸出" })).toEqual({
      score: null,
      checklist: ["有看到紅燈"],
    });
  });
});

describe("submitStep 答案格式不符合步驟種類", () => {
  it.each([
    ["文字題給了排序答案", textStep, { order: ["a", "b"] }],
    ["排序題給了文字答案", orderStep, { text: "a, b" }],
    ["選擇題給了字串", choiceStep, { selected: "x" }],
    ["CLI 題沒有貼內容", cliStep, {}],
    ["答案不是物件", textStep, "我的答案"],
    ["多了不認得的欄位", textStep, { text: "答案", extra: 1 }],
  ])("%s → 拒絕", (_name, step, answer) => {
    expect(() => submitStep(step, answer)).toThrow("答案格式不正確");
  });
});

describe("submitStep 錯誤種類", () => {
  it.each([
    ["格式錯誤", textStep, { order: [] }],
    ["排序答案少了項目", orderStep, { order: ["a"] }],
    ["選了不存在的選項", choiceStep, { selected: ["zzz"] }],
    ["單選題選了兩個", choiceStep, { selected: ["x", "y"] }],
  ])("%s → 丟出 AnswerError，讓後端知道是使用者的答案有問題", (_name, step, answer) => {
    expect(() => submitStep(step, answer)).toThrow(AnswerError);
  });
});
