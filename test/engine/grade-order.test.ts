import { describe, expect, it } from "vitest";
import { gradeOrder } from "../../src/engine/grade.js";

const items = ["a", "b", "c"];
const rules = [
  { before: "a", after: "b" },
  { before: "a", after: "c" },
];

describe("gradeOrder 排序題判分", () => {
  it("全部規則都符合 → 1 分", () => {
    expect(gradeOrder(items, rules, ["a", "b", "c"]).score).toBe(1);
  });

  it("全部規則都不符合 → 0 分", () => {
    expect(gradeOrder(items, rules, ["c", "b", "a"]).score).toBe(0);
  });

  it("符合一半的規則 → 0.5 分，並逐條回報結果", () => {
    const grade = gradeOrder(items, rules, ["b", "a", "c"]);
    expect(grade.score).toBe(0.5);
    expect(grade.results).toEqual([
      { before: "a", after: "b", ok: false },
      { before: "a", after: "c", ok: true },
    ]);
  });

  it("答案少了項目 → 拒絕", () => {
    expect(() => gradeOrder(items, rules, ["a", "b"])).toThrow("答案必須剛好包含每個項目一次");
  });

  it("答案有重複的項目 → 拒絕", () => {
    expect(() => gradeOrder(items, rules, ["a", "a", "b"])).toThrow("答案必須剛好包含每個項目一次");
  });

  it("答案有不存在的項目 → 拒絕", () => {
    expect(() => gradeOrder(items, rules, ["a", "b", "x"])).toThrow("答案必須剛好包含每個項目一次");
  });
});
