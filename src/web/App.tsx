import { useEffect, useState } from "react";
import { ApiError, type Me, api, configureApi } from "./api.js";
import { type Session, useAuth } from "./auth.js";
import { AboutPage } from "./pages/AboutPage.js";
import { AdminPage } from "./pages/AdminPage.js";
import { ExerciseList } from "./pages/ExerciseList.js";
import { ExercisePage } from "./pages/ExercisePage.js";
import { HelpPage } from "./pages/HelpPage.js";
import { LoginPage } from "./pages/LoginPage.js";
import { ReviewPage } from "./pages/ReviewPage.js";
import { useAsync } from "./useAsync.js";
import { useProgress } from "./useProgress.js";
import { hrefFor, useRoute } from "./useRoute.js";

export function App() {
  const auth = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const session = auth.status === "signed_in" ? auth.session : null;
  const route = useRoute();
  const help = route.page === "help";
  const about = route.page === "about";
  // 說明頁、關於頁：登入前後都看得到
  const publicPage = help || about;

  return (
    <>
      <header className="topbar">
        <a href={hrefFor({ page: "list" })} className="brand">
          Vibe Coding 道場
        </a>
        <span className="tagline">從需求到畫面，學會指揮 AI 開發</span>
        <nav className="topnav">
          <a href={hrefFor({ page: "about" })}>關於</a>
          <a href={hrefFor({ page: "help" })}>說明</a>
          {session && me?.isAdmin && <a href={hrefFor({ page: "admin" })}>管理</a>}
          {session && me?.isGuest && <span className="guest-badge">訪客試用中</span>}
          {session && <SignOutButton session={session} guest={me?.isGuest === true} />}
        </nav>
      </header>
      <main>
        {auth.status === "loading" && <p className="muted">載入中…</p>}
        {auth.status === "error" && <p className="error">{auth.message}</p>}
        {help && auth.status !== "loading" && <HelpPage signedIn={session !== null} />}
        {about && auth.status !== "loading" && <AboutPage signedIn={session !== null} />}
        {!publicPage && auth.status === "signed_out" && <LoginPage dev={auth.dev} onSignIn={auth.signIn} onGuest={auth.signInAsGuest} />}
        {!publicPage && session && <SignedIn session={session} onMe={setMe} />}
      </main>
    </>
  );
}

function SignOutButton({ session, guest }: { session: Session; guest: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="signout"
      disabled={busy}
      onClick={() => {
        // 訪客登出後就找不回這個訪客身分，作答紀錄也看不到了
        if (guest && !window.confirm("結束試用後，這次訪客的作答紀錄就看不到了。確定要結束嗎？")) return;
        setBusy(true);
        session.signOut().finally(() => setBusy(false));
      }}
    >
      {guest ? "結束試用" : "登出"}
    </button>
  );
}

function SignedIn({ session, onMe }: { session: Session; onMe: (me: Me | null) => void }) {
  // 子元件呼叫 API 之前就要設定好
  configureApi({ token: session.token, onUnauthorized: () => void session.signOut() });
  const me = useAsync(api.me, [session]);
  const data = me.status === "done" ? me.data : null;

  useEffect(() => {
    onMe(data);
    return () => onMe(null);
  }, [data, onMe]);

  if (me.status === "loading") return <p className="muted">載入中…</p>;
  if (me.status === "error") {
    const notAllowed = me.error instanceof ApiError && me.error.status === 403;
    return (
      <div className="login-page">
        <h1>{notAllowed ? "尚未開通" : "發生錯誤"}</h1>
        <p>{notAllowed ? "這個 Google 帳號還不能使用，請聯絡管理員幫你開通。" : me.error.message}</p>
        <button type="button" onClick={() => void session.signOut()}>
          換一個帳號登入
        </button>
        <p className="small">
          <a href="#/help">看使用說明與常見問題</a>
        </p>
      </div>
    );
  }
  return <Pages me={me.data} />;
}

function Pages({ me }: { me: Me }) {
  const route = useRoute();
  const state = useProgress();
  if (route.page === "admin") {
    return me.isAdmin ? <AdminPage /> : <p className="error">只有管理員可以使用這一頁。</p>;
  }
  if (state.status === "loading") return <p className="muted">載入中…</p>;
  if (state.status === "error") return <p className="error">{state.error.message}</p>;
  const { progress, actions, saveStatus } = state;
  return (
    <>
      {route.page === "list" && <ExerciseList progress={progress} name={me.name} guest={me.isGuest === true} />}
      {route.page === "exercise" && (
        <ExercisePage key={route.id} id={route.id} progress={progress} actions={actions} saveStatus={saveStatus} />
      )}
      {route.page === "review" && <ReviewPage key={route.id} id={route.id} progress={progress} actions={actions} />}
    </>
  );
}
