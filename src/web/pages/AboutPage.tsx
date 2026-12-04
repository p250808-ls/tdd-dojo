import { api } from "../api.js";
import { Markdown } from "../Markdown.js";
import { useAsync } from "../useAsync.js";
import { hrefFor } from "../useRoute.js";

/** 關於這個作品（content/about.md）；登入前也看得到 */
export function AboutPage({ signedIn }: { signedIn: boolean }) {
  const state = useAsync(api.about, []);
  return (
    <div className="help-page about-page">
      <a href={hrefFor({ page: "list" })} className="back">
        ← {signedIn ? "題目列表" : "回登入頁"}
      </a>
      {state.status === "loading" && <p className="muted">載入中…</p>}
      {state.status === "error" && <p className="error">{state.error.message}</p>}
      {state.status === "done" && (
        <div className="help-content">
          <Markdown>{state.data.markdown}</Markdown>
        </div>
      )}
      {!signedIn && (
        <p className="about-try">
          <a href={hrefFor({ page: "list" })}>回登入頁試用 →</a>
        </p>
      )}
    </div>
  );
}
