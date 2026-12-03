import { describe, expect, it } from "vitest";
import { totalScore } from "../../src/engine/grade.js";

describe("totalScore 題目總分", () => {
  it("全部滿分 → 100", () => {
    expect(totalScore([1, 1, 1])).toBe(100);
  });

  it("取平均再換成百分比", () => {
    expect(totalScore([1, 0.5])).toBe(75);
  });

  it("四捨五入到小數 2 位", () => {
    expect(totalScore([1, 0, 0])).toBe(33.33);
    expect(totalScore([1, 1, 0])).toBe(66.67);
  });

  it("沒有計分步驟 → null（不是 0 分）", () => {
    expect(totalScore([])).toBeNull();
  });
});
