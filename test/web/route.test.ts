import { describe, expect, it } from "vitest";
import { hrefFor, parseRoute } from "../../src/web/useRoute.js";

describe("網址與頁面的對應", () => {
  it.each([
    ["", { page: "list" }],
    ["#/", { page: "list" }],
    ["#/ex/cart-discount", { page: "exercise", id: "cart-discount" }],
    ["#/ex/cart-discount/review", { page: "review", id: "cart-discount" }],
    ["#/亂打的網址", { page: "list" }],
    ["#/admin", { page: "admin" }],
    ["#/help", { page: "help" }],
    ["#/about", { page: "about" }],
  ])("%s → %o", (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
  });

  it("產生的網址解析回來是同一頁", () => {
    for (const route of [{ page: "list" }, { page: "exercise", id: "a-b" }, { page: "review", id: "a-b" }, { page: "admin" }, { page: "help" }, { page: "about" }] as const) {
      expect(parseRoute(hrefFor(route))).toEqual(route);
    }
  });
});
