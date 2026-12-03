import { describe, expect, it } from "vitest";
import { gradeChoice } from "../../src/engine/grade.js";

const single = [
  { id: "a", correct: false },
  { id: "b", correct: true },
  { id: "c", correct: false },
];

// 4 個正確、2 個錯誤，和審查題的配置一樣
const multi = [
  { id: "r1", correct: true },
  { id: "r2", correct: true },
  { id: "r3", correct: true },
  { id: "r4", correct: true },
  { id: "w1", correct: false },
  { id: "w2", correct: false },
];

describe("gradeChoice 單選", () => {
  it("選對 → 1 分", () => {
    expect(gradeChoice(single, false, ["b"])).toBe(1);
  });

  it("選錯 → 0 分", () => {
    expect(gradeChoice(single, false, ["a"])).toBe(0);
  });

  it("單選卻選了兩個 → 拒絕", () => {
    expect(() => gradeChoice(single, false, ["a", "b"])).toThrow("單選題只能選一個");
  });

  it("什麼都沒選 → 拒絕", () => {
    expect(() => gradeChoice(single, false, [])).toThrow("單選題只能選一個");
  });
});

describe("gradeChoice 複選", () => {
  it("剛好選出全部正確項目 → 1 分", () => {
    expect(gradeChoice(multi, true, ["r1", "r2", "r3", "r4"])).toBe(1);
  });

  it("只選出一半的正確項目 → 0.5 分", () => {
    expect(gradeChoice(multi, true, ["r1", "r2"])).toBe(0.5);
  });

  it("全部正確再多選一個錯的 → 1 − 1/2 = 0.5 分", () => {
    expect(gradeChoice(multi, true, ["r1", "r2", "r3", "r4", "w1"])).toBe(0.5);
  });

  it("全部都選 → 0 分（不能靠全選拿分）", () => {
    expect(gradeChoice(multi, true, ["r1", "r2", "r3", "r4", "w1", "w2"])).toBe(0);
  });

  it("只選錯的 → 最低 0 分，不會變負數", () => {
    expect(gradeChoice(multi, true, ["w1", "w2"])).toBe(0);
  });

  it("什麼都沒選 → 0 分", () => {
    expect(gradeChoice(multi, true, [])).toBe(0);
  });
});

describe("gradeChoice 複選的邊界", () => {
  it("選項全部都是正確的，全選 → 1 分（不會因為沒有錯誤選項而算不出分數）", () => {
    const allCorrect = [
      { id: "a", correct: true },
      { id: "b", correct: true },
    ];
    expect(gradeChoice(allCorrect, true, ["a", "b"])).toBe(1);
  });
});

describe("gradeChoice 不合理的答案", () => {
  it("選了不存在的選項 → 拒絕", () => {
    expect(() => gradeChoice(multi, true, ["r1", "x"])).toThrow("選項不存在：x");
  });

  it("同一個選項選兩次 → 拒絕", () => {
    expect(() => gradeChoice(multi, true, ["r1", "r1"])).toThrow("選項重複：r1");
  });
});
