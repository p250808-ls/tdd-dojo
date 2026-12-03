import { useState } from "react";

export function LoginPage({ dev, onSignIn }: { dev: boolean; onSignIn: (devEmail?: string) => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async (devEmail?: string) => {
    setBusy(true);
    setError(null);
    try {
      await onSignIn(devEmail);
    } catch (e) {
      setError((e as Error).message || "登入失敗，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <h1>用 TDD 的方式思考，再交給 AI 實作</h1>
      <p className="muted">
        每一題都是一段真實的需求：找出要驗證的行為、排出測試順序、下指令給 AI、檢查 AI 的成果。不用寫程式，練的是思考。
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
      <p className="small">
        登入有問題？<a href="#/help">看使用說明與常見問題</a>
      </p>
    </div>
  );
}
