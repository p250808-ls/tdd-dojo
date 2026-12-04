import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from "jose";

/** 登入的人（只留 Email 和 Google 名稱） */
export interface AuthUser {
  uid: string;
  email: string;
  name: string;
  /** 訪客（Firebase 匿名登入）：沒有真的 Email */
  guest?: true;
}

/** 訪客的代號用 .invalid 網域（保留給「不存在」的網域），不會和真的 Email 重複 */
const GUEST_DOMAIN = "@guest.invalid";
export const guestEmail = (uid: string): string => `${uid}${GUEST_DOMAIN}`;
export const isGuestEmail = (email: string): boolean => email.endsWith(GUEST_DOMAIN);
/** SQL like 用的樣式 */
export const GUEST_EMAIL_PATTERN = `%${GUEST_DOMAIN}`;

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
    const provider = (payload.firebase as { sign_in_provider?: unknown } | undefined)?.sign_in_provider;
    if (provider === "anonymous" && payload.sub) {
      return { uid: payload.sub, email: guestEmail(payload.sub), name: "訪客", guest: true };
    }
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
    if (!payload.sub || !email || payload.email_verified !== true) {
      throw new AuthError("這個帳號沒有已驗證的 Email");
    }
    const name = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : email.split("@")[0]!;
    return { uid: payload.sub, email, name };
  };
}
