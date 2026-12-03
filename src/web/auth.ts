import { useEffect, useState } from "react";

/** 後端 GET /api/config 給的登入設定：正式環境用 Firebase，開發模式輸入 Email 就能登入 */
export type AuthConfig = { firebase: { apiKey: string; authDomain: string; projectId: string } } | { dev: true };

export interface Session {
  /** 每次呼叫 API 前取得 token（Firebase 會自動更新快過期的 token） */
  token(): Promise<string>;
  signOut(): Promise<void>;
}

export type AuthState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "signed_out"; dev: boolean; signIn: (devEmail?: string) => Promise<void> }
  | { status: "signed_in"; session: Session };

const DEV_KEY = "tdd-dojo:dev-email";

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
        unsubscribe = setupDev(setState);
      } else {
        unsubscribe = await setupFirebase(config.firebase, setState);
      }
    })().catch((e: Error) => alive && setState({ status: "error", message: e.message }));
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, []);

  return state;
}

/** 開發模式：Email 存在 sessionStorage，token 是「dev:<email>」 */
function setupDev(setState: (s: AuthState) => void): () => void {
  const show = () => {
    const email = sessionStorage.getItem(DEV_KEY);
    if (email) {
      setState({
        status: "signed_in",
        session: {
          token: async () => `dev:${email}`,
          signOut: async () => {
            sessionStorage.removeItem(DEV_KEY);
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
      });
    }
  };
  show();
  return () => {};
}

async function setupFirebase(
  options: { apiKey: string; authDomain: string; projectId: string },
  setState: (s: AuthState) => void,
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

  await auth.getRedirectResult(firebaseAuth).catch(() => null);
  return auth.onAuthStateChanged(firebaseAuth, (user) => {
    if (user) {
      setState({
        status: "signed_in",
        session: { token: () => user.getIdToken(), signOut: () => auth.signOut(firebaseAuth) },
      });
    } else {
      setState({ status: "signed_out", dev: false, signIn });
    }
  });
}
