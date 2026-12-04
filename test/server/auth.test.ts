import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { AuthError, type VerifyToken, firebaseVerifier } from "../../src/server/auth.js";

const PROJECT = "tdd-dojo-test";
let verify: VerifyToken;
let sign: (claims: Record<string, unknown>, options?: { project?: string; expires?: string; key?: "other" }) => Promise<string>;

beforeAll(async () => {
  const good = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(good.publicKey)), kid: "k1", alg: "RS256" };
  verify = firebaseVerifier(PROJECT, createLocalJWKSet({ keys: [jwk] }));
  sign = (claims, options = {}) => {
    const project = options.project ?? PROJECT;
    return new SignJWT({ email_verified: true, auth_time: Math.floor(Date.now() / 1000) - 10, ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(`https://securetoken.google.com/${project}`)
      .setAudience(project)
      .setSubject("uid-1")
      .setIssuedAt()
      .setExpirationTime(options.expires ?? "1h")
      .sign(options.key === "other" ? other.privateKey : good.privateKey);
  };
});

describe("firebaseVerifier 驗證 Firebase 的 ID token", () => {
  it("合格的 token → 回傳 uid、小寫 Email、名稱", async () => {
    const token = await sign({ email: "Amy@Example.com", name: "Amy 王" });
    expect(await verify(token)).toEqual({ uid: "uid-1", email: "amy@example.com", name: "Amy 王" });
  });

  it("沒有名稱 → 用 Email @ 前面的部分", async () => {
    const token = await sign({ email: "bob@example.com" });
    expect((await verify(token)).name).toBe("bob");
  });

  it.each([
    ["別的 Firebase 專案", () => sign({ email: "a@example.com" }, { project: "other-project" })],
    ["過期", () => sign({ email: "a@example.com" }, { expires: "-1m" })],
    ["簽章用的不是 Google 的金鑰", () => sign({ email: "a@example.com" }, { key: "other" })],
    ["沒有 Email", () => sign({})],
    ["Email 沒有驗證過", () => sign({ email: "a@example.com", email_verified: false })],
    ["不是 token", async () => "abc.def.ghi"],
  ])("%s → AuthError", async (_name, makeToken) => {
    await expect(verify(await makeToken())).rejects.toBeInstanceOf(AuthError);
  });

  it("匿名登入（訪客）→ 標成訪客，給一個不會和真的 Email 重複的代號", async () => {
    const token = await sign({ email_verified: undefined, firebase: { sign_in_provider: "anonymous" } });
    expect(await verify(token)).toEqual({ uid: "uid-1", email: "uid-1@guest.invalid", name: "訪客", guest: true });
  });

  it("匿名登入的 token 也要是這個專案的", async () => {
    const token = await sign({ firebase: { sign_in_provider: "anonymous" } }, { project: "other-project" });
    await expect(verify(token)).rejects.toBeInstanceOf(AuthError);
  });
});
