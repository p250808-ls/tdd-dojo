import { describe, expect, it } from "vitest";
import { switchOn } from "../../src/server/serve.js";

describe("switchOn 讀開關型的變數（例如 ALLOW_GUESTS）", () => {
  it.each(["true", "TRUE", "1", "on", "yes", " true "])("%j → 開", (value) => {
    expect(switchOn(value)).toBe(true);
  });

  it.each([undefined, "", "false", "0", "off", "no", "隨便"])("%j → 關", (value) => {
    expect(switchOn(value)).toBe(false);
  });
});
