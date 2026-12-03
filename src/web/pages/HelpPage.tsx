import { api } from "../api.js";
import { Markdown } from "../Markdown.js";
import { useAsync } from "../useAsync.js";
import { hrefFor } from "../useRoute.js";

/** 操作說明＋常見問題（content/guide.md）；登入前也看得到 */
export function HelpPage({ signedIn }: { signedIn: boolean }) {
  const state = useAsync(api.guide, []);
  return (
    <div className="help-page">
      <a href={hrefFor({ page: "list" })} className="back">
        ← {signedIn ? "題目列表" : "回登入頁"}
      </a>
      <h1>使用說明與常見問題</h1>
      {state.status === "loading" && <p className="muted">載入中…</p>}
      {state.status === "error" && <p className="error">{state.error.message}</p>}
      {state.status === "done" && (
        <div className="help-content">
          <Markdown>{state.data.markdown}</Markdown>
        </div>
      )}
    </div>
  );
}
