import { useState } from "react";

export function LoginPage({
  dev,
  onSignIn,
  onGuest,
}: {
  dev: boolean;
  onSignIn: (devEmail?: string) => Promise<void>;
  /** 開放訪客試用時才有 */
  onGuest?: () => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message || "登入失敗，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const signIn = (devEmail?: string) => run(() => onSignIn(devEmail));

  return (
    <div className="login-page">
      <h1>先想清楚什麼是對的，再交給 AI 實作</h1>
      <p className="muted">
        學會 vibe coding 的整套思考：需求探索 → 使用者流程 → 驗收條件 → 用 TDD 指揮 AI 寫程式 → 畫面 → 美化。
        每一題都是一段真實的需求，不用寫程式，練的是每一步要決定什麼、交給 AI 什麼。
      </p>
      {dev ? (
        <form
          className="dev-login"
          onSubmit={(e) => {
            e.preventDefault();
            void signIn(email);
          }}
        >
          <label>
            Email（開發模式，不用密碼）
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="submit" className="primary" disabled={busy}>
            登入
          </button>
        </form>
      ) : (
        <button type="button" className="primary google" disabled={busy} onClick={() => void signIn()}>
          {busy ? "登入中…" : "用 Google 帳號登入"}
        </button>
      )}
      {error && <p className="error">{error}</p>}
      <p className="muted small">只有開通的帳號能使用。網站只會記下你的 Email 和 Google 名稱。</p>
      {onGuest && (
        <div className="guest-login">
          <p>
            <strong>沒有帳號，想先看看？</strong>
            <br />
            用訪客身分試用：不用登入，所有題目都能作答。作答只保留在這個瀏覽器，看不到其他同學的答案。
          </p>
          <button type="button" disabled={busy} onClick={() => void run(onGuest)}>
            以訪客身分試用
          </button>
        </div>
      )}
      <p className="small">
        登入有問題？<a href="#/help">看使用說明與常見問題</a>　·　<a href="#/about">關於這個作品</a>
      </p>
    </div>
  );
}
