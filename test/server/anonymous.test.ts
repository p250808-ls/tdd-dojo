import { describe, expect, it, vi } from "vitest";
import { anonymousProbe, cachedSwitch } from "../../src/server/anonymous.js";

/** 假的 fetch：依網址回傳設定好的回應，並記下呼叫 */
function fakeFetch(responses: Record<string, { status: number; body: unknown } | Error>) {
  const calls: { url: string; body: unknown }[] = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const key = Object.keys(responses).find((k) => u.includes(k))!;
    const r = responses[key]!;
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body), { status: r.status });
  };
  return { fetch: fetch as typeof globalThis.fetch, calls };
}

describe("anonymousProbe 偵測 Firebase 有沒有開匿名登入", () => {
  it("申請得到匿名帳號 → 有開；而且馬上把這個帳號刪掉", async () => {
    const { fetch, calls } = fakeFetch({
      "accounts:signUp": { status: 200, body: { idToken: "tok-1" } },
      "accounts:delete": { status: 200, body: {} },
    });
    expect(await anonymousProbe("key-1", fetch)()).toBe(true);
    expect(calls.map((c) => c.url.split("?")[0]!.split("/").at(-1))).toEqual(["accounts:signUp", "accounts:delete"]);
    expect(calls[1]!.body).toEqual({ idToken: "tok-1" });
    expect(calls.every((c) => c.url.endsWith("?key=key-1"))).toBe(true);
  });

  it("Firebase 拒絕（匿名登入關掉了）→ 沒開", async () => {
    const { fetch, calls } = fakeFetch({
      "accounts:signUp": { status: 400, body: { error: { message: "ADMIN_ONLY_OPERATION" } } },
    });
    expect(await anonymousProbe("key-1", fetch)()).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("連不上 Firebase → 不知道（null）", async () => {
    const { fetch } = fakeFetch({ "accounts:signUp": new Error("network down") });
    expect(await anonymousProbe("key-1", fetch)()).toBeNull();
  });

  it("刪除失敗也算有開（帳號只是沒刪掉）", async () => {
    const { fetch } = fakeFetch({
      "accounts:signUp": { status: 200, body: { idToken: "tok-1" } },
      "accounts:delete": new Error("network down"),
    });
    expect(await anonymousProbe("key-1", fetch)()).toBe(true);
  });
});

describe("cachedSwitch 把偵測結果記一段時間，不要每次都問", () => {
  it("時間內用記住的結果；過了時間再問一次", async () => {
    let now = 0;
    const check = vi.fn(async () => true);
    const get = cachedSwitch(check, 60_000, () => now);
    expect(await get()).toBe(true);
    now = 59_000;
    expect(await get()).toBe(true);
    expect(check).toHaveBeenCalledTimes(1);
    check.mockResolvedValue(false);
    now = 61_000;
    expect(await get()).toBe(false);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("不知道（連不上）時沿用上次的結果；第一次就不知道時當作有開", async () => {
    let now = 0;
    const check = vi.fn<() => Promise<boolean | null>>(async () => null);
    const get = cachedSwitch(check, 60_000, () => now);
    expect(await get()).toBe(true);
    check.mockResolvedValue(false);
    now = 61_000;
    expect(await get()).toBe(false);
    check.mockResolvedValue(null);
    now = 122_000;
    expect(await get()).toBe(false);
  });

  it("同時有很多人打開網站，只問一次", async () => {
    const check = vi.fn(async () => true);
    const get = cachedSwitch(check, 60_000, () => 0);
    await Promise.all([get(), get(), get()]);
    expect(check).toHaveBeenCalledTimes(1);
  });
});
