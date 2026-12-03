import { describe, expect, it } from "vitest";
import { inviteMessage } from "../../src/web/invite.js";

describe("inviteMessage 邀請訊息", () => {
  it("包含網址、要用哪個 Google 帳號登入、怎麼開始", () => {
    const text = inviteMessage("https://dojo.example.com/", "cat@example.com");
    expect(text).toContain("https://dojo.example.com/");
    expect(text).toContain("cat@example.com");
    expect(text).toContain("用 Google 帳號登入");
    expect(text).toContain("不用寫程式");
  });
});
