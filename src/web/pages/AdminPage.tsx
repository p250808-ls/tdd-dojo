import { useState } from "react";
import { type AdminProgress, type AllowedEmail, api } from "../api.js";
import type { ExerciseStatus } from "../../engine/progress.js";
import { inviteMessage } from "../invite.js";
import { formatTime, useAsync } from "../useAsync.js";
import { hrefFor } from "../useRoute.js";

/** 管理頁：白名單、每個人的進度。管理員本身由 ADMIN_EMAILS 指定，不在這裡改 */
export function AdminPage() {
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);
  return (
    <div className="admin-page">
      <a href={hrefFor({ page: "list" })} className="back">
        ← 題目列表
      </a>
      <h1>管理</h1>
      <AllowedSection onChange={reload} />
      <ProgressSection version={version} />
      <BackupSection />
    </div>
  );
}

function AllowedSection({ onChange }: { onChange: () => void }) {
  const [version, setVersion] = useState(0);
  const list = useAsync(api.admin.allowed, [version]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);

  const refresh = () => {
    setVersion((v) => v + 1);
    onChange();
  };

  const add = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const entry = await api.admin.allow(email);
      setMessage({ ok: true, text: `已開通 ${entry.email}，對方用這個 Google 帳號登入就能使用。` });
      setInvite(inviteMessage(`${location.origin}/`, entry.email));
      setEmail("");
      refresh();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (target: string) => {
    setBusy(true);
    setMessage(null);
    setInvite(null);
    try {
      await api.admin.disallow(target);
      setMessage({ ok: true, text: `已移除 ${target}。他的作答紀錄會保留，但不能再登入。` });
      setConfirming(null);
      refresh();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="admin-section">
      <h2>白名單</h2>
      <p className="muted">
        加進來的 Google 帳號才能登入。管理員（Railway 變數 <code>ADMIN_EMAILS</code>）不用加也能登入。
      </p>
      <form
        className="allow-form"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          type="email"
          required
          placeholder="例：classmate@gmail.com"
          aria-label="要開通的 Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button type="submit" className="primary" disabled={busy}>
          加入
        </button>
      </form>
      {message && <p className={message.ok ? "notice" : "error"}>{message.text}</p>}
      {invite && <InviteBox text={invite} />}

      {list.status === "loading" && <p className="muted">載入中…</p>}
      {list.status === "error" && <p className="error">{list.error.message}</p>}
      {list.status === "done" && list.data.length === 0 && <p className="muted">白名單目前是空的。</p>}
      {list.status === "done" && list.data.length > 0 && (
        <ul className="allowed-list">
          {list.data.map((entry: AllowedEmail) => (
            <li key={entry.email} data-email={entry.email}>
              <div>
                <div className="allowed-email">{entry.email}</div>
                <div className="muted small">
                  {entry.addedBy} 於 {formatTime(entry.createdAt)} 加入
                </div>
              </div>
              {confirming === entry.email ? (
                <span className="confirm-inline">
                  確定移除？
                  <button type="button" className="danger" disabled={busy} onClick={() => void remove(entry.email)}>
                    移除
                  </button>
                  <button type="button" onClick={() => setConfirming(null)}>
                    取消
                  </button>
                </span>
              ) : (
                <button type="button" onClick={() => setConfirming(entry.email)}>
                  移除…
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ProgressSection({ version }: { version: number }) {
  const state = useAsync(api.admin.progress, [version]);
  return (
    <section className="admin-section">
      <h2>大家的進度</h2>
      {state.status === "loading" && <p className="muted">載入中…</p>}
      {state.status === "error" && <p className="error">{state.error.message}</p>}
      {state.status === "done" && <ProgressTable data={state.data} />}
    </section>
  );
}

function ProgressTable({ data }: { data: AdminProgress }) {
  const guests = data.guests > 0 && <p className="muted small">另外有 {data.guests} 位訪客試用過（訪客不列在表裡）。</p>;
  if (data.people.length === 0) {
    return (
      <>
        <p className="muted">還沒有人登入過。</p>
        {guests}
      </>
    );
  }
  return (
    <>
      {guests}
      <div className="table-scroll">
      <table className="progress-table">
        <thead>
          <tr>
            <th>使用者</th>
            {data.exercises.map((e) => (
              <th key={e.id}>{e.title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.people.map((p) => (
            <tr key={p.email} data-email={p.email}>
              <th scope="row">
                <div className="person-name">
                  {p.name}
                  {p.isAdmin && <span className="tag">管理員</span>}
                  {!p.allowed && <span className="tag tag-off">已移除</span>}
                </div>
                <div className="muted small">{p.email}</div>
                <div className="muted small">最後登入 {formatTime(p.lastLoginAt)}</div>
              </th>
              {data.exercises.map((e) => (
                <td key={e.id}>
                  <StatusCell status={p.statuses[e.id]} stepCount={e.stepCount} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

function StatusCell({ status, stepCount }: { status?: ExerciseStatus; stepCount: number }) {
  switch (status?.state) {
    case "submitted":
      return (
        <span className="status-done">
          {status.score === null ? "已交卷" : `${status.score} 分`}
          <span className="muted small"> {formatTime(status.submittedAt)}</span>
        </span>
      );
    case "in_progress":
      return (
        <span className="status-progress">
          第 {Math.min(status.stepIndex + 1, stepCount)}／{stepCount} 步
        </span>
      );
    case "outdated":
      return <span className="status-outdated">題目已更新</span>;
    default:
      return <span className="muted">—</span>;
  }
}

/** 開通後可以複製、傳給對方的邀請訊息 */
function InviteBox({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="invite">
      <div className="starter-head">
        傳給對方的邀請訊息
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(text).then(() => setCopied(true));
          }}
        >
          {copied ? "已複製 ✓" : "複製"}
        </button>
      </div>
      <pre>{text}</pre>
    </div>
  );
}

function BackupSection() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const download = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { filename, blob } = await api.admin.backup();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setMessage({ ok: true, text: `已下載 ${filename}，請存在安全的地方（裡面有大家的 Email 和答案）。` });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="admin-section">
      <h2>資料備份</h2>
      <p className="muted">
        每週日凌晨會自動備份一次，存在 GitHub（保留 90 天）。重要的時候（例如課程結束、大改題目之前）也可以手動下載一份。
        還原的方法見 <code>docs/04_管理與維護.md</code>。
      </p>
      <button type="button" className="primary" disabled={busy} onClick={() => void download()}>
        {busy ? "準備中…" : "下載備份"}
      </button>
      {message && <p className={message.ok ? "notice" : "error"}>{message.text}</p>}
    </section>
  );
}
