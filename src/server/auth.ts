import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from "jose";

/** 登入的人（只留 Email 和 Google 名稱） */
export interface AuthUser {
  uid: string;
  email: string;
  name: string;
}

/** token 無效、過期或不是這個專案的 */
export class AuthError extends Error {}

export type VerifyToken = (token: string) => Promise<AuthUser>;

const GOOGLE_KEYS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

/** 驗證 Firebase 的 ID token；keys 預設用 Google 公開的金鑰 */
export function firebaseVerifier(projectId: string, keys?: JWTVerifyGetKey): VerifyToken {
  const keySet = keys ?? createRemoteJWKSet(new URL(GOOGLE_KEYS));
  return async (token) => {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, keySet, {
        algorithms: ["RS256"],
        issuer: `https://securetoken.google.com/${projectId}`,
        audience: projectId,
      }));
    } catch {
      throw new AuthError("登入已失效，請重新登入");
    }
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
    if (!payload.sub || !email || payload.email_verified !== true) {
      throw new AuthError("這個帳號沒有已驗證的 Email");
    }
    const name = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : email.split("@")[0]!;
    return { uid: payload.sub, email, name };
  };
}
