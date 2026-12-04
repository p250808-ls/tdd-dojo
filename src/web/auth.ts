import { useEffect, useState } from "react";

/** 後端 GET /api/config 給的登入設定：正式環境用 Firebase，開發模式輸入 Email 就能登入 */
export type AuthConfig = (
  | { firebase: { apiKey: string; authDomain: string; projectId: string } }
  | { dev: true }
) & {
  /** 開放訪客試用（匿名登入） */
  guest?: boolean;
};

export interface Session {
  /** 每次呼叫 API 前取得 token（Firebase 會自動更新快過期的 token） */
  token(): Promise<string>;
  signOut(): Promise<void>;
}

export type AuthState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "signed_out";
      dev: boolean;
      signIn: (devEmail?: string) => Promise<void>;
      /** 開放訪客試用時才有 */
      signInAsGuest?: () => Promise<void>;
    }
  | { status: "signed_in"; session: Session };

const DEV_KEY = "tdd-dojo:dev-email";
const DEV_GUEST_KEY = "tdd-dojo:dev-guest";

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let alive = true;
    (async () => {
      const res = await fetch("/api/config");
      if (!res.ok) throw new Error(`無法取得登入設定（${res.status}）`);
      const config = (await res.json()) as AuthConfig;
      if (!alive) return;
      if ("dev" in config) {
        unsubscribe = setupDev(setState, config.guest === true);
      } else {
        unsubscribe = await setupFirebase(config.firebase, setState, config.guest === true);
      }
    })().catch((e: Error) => alive && setState({ status: "error", message: e.message }));
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, []);

  return state;
}

/** 開發模式：Email 存在 sessionStorage，token 是「dev:<email>」；訪客是「dev-guest:<代號>」 */
function setupDev(setState: (s: AuthState) => void, guest: boolean): () => void {
  const show = () => {
    const email = sessionStorage.getItem(DEV_KEY);
    const guestId = sessionStorage.getItem(DEV_GUEST_KEY);
    if (email || guestId) {
      setState({
        status: "signed_in",
        session: {
          token: async () => (email ? `dev:${email}` : `dev-guest:${guestId}`),
          signOut: async () => {
            sessionStorage.removeItem(DEV_KEY);
            sessionStorage.removeItem(DEV_GUEST_KEY);
            show();
          },
        },
      });
    } else {
      setState({
        status: "signed_out",
        dev: true,
        signIn: async (devEmail) => {
          if (devEmail) sessionStorage.setItem(DEV_KEY, devEmail.trim());
          show();
        },
        signInAsGuest: guest
          ? async () => {
              sessionStorage.setItem(DEV_GUEST_KEY, crypto.randomUUID());
              show();
            }
          : undefined,
      });
    }
  };
  show();
  return () => {};
}

async function setupFirebase(
  options: { apiKey: string; authDomain: string; projectId: string },
  setState: (s: AuthState) => void,
  guest: boolean,
): Promise<() => void> {
  const { initializeApp } = await import("firebase/app");
  const auth = await import("firebase/auth");
  const app = initializeApp(options);
  const firebaseAuth = auth.getAuth(app);
  firebaseAuth.languageCode = "zh-TW";

  const signIn = async () => {
    const provider = new auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      await auth.signInWithPopup(firebaseAuth, provider);
    } catch (error) {
      const code = (error as { code?: string }).code;
      // 瀏覽器擋掉彈出視窗時，改用整頁跳轉
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        await auth.signInWithRedirect(firebaseAuth, provider);
        return;
      }
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
      throw error;
    }
  };

  const signInAsGuest = guest
    ? async () => {
        try {
          await auth.signInAnonymously(firebaseAuth);
        } catch (error) {
          const code = (error as { code?: string }).code;
          // Firebase 主控台剛關掉匿名登入（網站最多 5 分鐘後才會隱藏按鈕）
          if (code === "auth/admin-restricted-operation" || code === "auth/operation-not-allowed") {
            throw new Error("目前不開放訪客試用");
          }
          throw error;
        }
      }
    : undefined;

  await auth.getRedirectResult(firebaseAuth).catch(() => null);
  return auth.onAuthStateChanged(firebaseAuth, (user) => {
    if (user) {
      setState({
        status: "signed_in",
        session: { token: () => user.getIdToken(), signOut: () => auth.signOut(firebaseAuth) },
      });
    } else {
      setState({ status: "signed_out", dev: false, signIn, signInAsGuest });
    }
  });
}
