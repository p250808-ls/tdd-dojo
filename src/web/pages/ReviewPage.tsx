import { useState } from "react";
import { ApiError, type PeerView, type PublicStep, api } from "../api.js";
import { Markdown } from "../Markdown.js";
import { type Progress, latestAttempt } from "../../engine/progress.js";
import { StepFeedbackView } from "../steps/StepFeedbackView.js";
import { StepInput } from "../steps/StepInput.js";
import { type AsyncState, formatTime, useAsync } from "../useAsync.js";
import type { ProgressActions } from "../useProgress.js";
import { hrefFor, navigate } from "../useRoute.js";

export function ReviewPage({ id, progress, actions }: { id: string; progress: Progress; actions: ProgressActions }) {
  const attempt = [...progress.attempts].reverse().find((a) => a.exerciseId === id && a.status === "submitted");
  const state = useAsync(() => api.exercise(id, attempt?.seed ?? 0), [id, attempt?.seed]);
  const peers = useAsync(() => (attempt ? api.peers(id) : Promise.resolve(null)), [id, attempt?.id]);
  const [error, setError] = useState<string | null>(null);

  if (!attempt) {
    return (
      <p>
        這題還沒有交卷的紀錄。<a href={hrefFor({ page: "exercise", id })}>去作答</a>
      </p>
    );
  }
  if (state.status === "loading") return <p className="muted">載入中…</p>;
  if (state.status === "error") return <p className="error">{state.error.message}</p>;

  const exercise = state.data;
  const outdated = exercise.version !== attempt.exerciseVersion;
  const restart = async () => {
    const latest = latestAttempt(progress, id);
    try {
      if (latest?.status !== "in_progress" || latest.exerciseVersion !== exercise.version) await actions.start(id);
      navigate({ page: "exercise", id });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="review-page">
      <a href={hrefFor({ page: "list" })} className="back">
        ← 題目列表
      </a>
      <h1>{exercise.title}：回顧</h1>
      <div className="review-summary">
        <div className="total">
          {attempt.score === null || attempt.score === undefined ? "自評題（不計分）" : `總分 ${attempt.score} 分`}
        </div>
        <div className="muted">交卷時間：{attempt.submittedAt ? formatTime(attempt.submittedAt) : "—"}</div>
        <PeerSummary peers={peers} />
        <div className="actions">
          <button type="button" className="primary" onClick={() => void restart()}>
            重新練習這題
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
      {outdated && <p className="status-outdated">這題的內容在你交卷後更新過，以下顯示的是新版題目，可能和你作答時不同。</p>}

      <details className="requirement">
        <summary>需求</summary>
        <Markdown>{exercise.requirement}</Markdown>
      </details>

      {exercise.steps.map((step, i) => {
        const record = attempt.steps[step.id];
        if (!record?.feedback) return null;
        return (
          <section key={step.id} className="step-card review" data-step={step.id}>
            <div className="step-label">第 {i + 1} 步</div>
            <h2>{step.title}</h2>
            <Markdown>{step.prompt}</Markdown>
            <h3>你的答案</h3>
            <StepInput step={step} answer={record.answer} locked onChange={() => {}} />
            <StepFeedbackView
              step={step}
              feedback={record.feedback}
              selfCheck={record.selfCheck}
              onSelfCheck={(c) => actions.selfCheck(attempt, step.id, c)}
            />
            {peers.status === "done" && peers.data && <PeerAnswers step={step} view={peers.data} />}
          </section>
        );
      })}
    </div>
  );
}

function PeerSummary({ peers }: { peers: AsyncState<PeerView | null> }) {
  if (peers.status === "loading") return null;
  if (peers.status === "error") {
    // 403 是規則（例如訪客看不到同學的答案），不是錯誤
    if (peers.error instanceof ApiError && peers.error.status === 403) return <p className="muted">{peers.error.message}</p>;
    return <p className="error">別人的答案載入失敗：{peers.error.message}</p>;
  }
  const people = peers.data?.people ?? [];
  if (people.length === 0) return <p className="muted">還沒有其他人交卷，之後再回來看看別人怎麼答。</p>;
  return (
    <div className="peer-summary">
      <span className="muted">也交卷的人：</span>
      {people.map((p) => (
        <span key={p.name + p.submittedAt} className="peer-chip">
          {p.name}
          {p.score !== null && ` · ${p.score} 分`}
        </span>
      ))}
    </div>
  );
}

/** 每一步下面列出別人的答案；選擇、找錯題只顯示平均得分 */
function PeerAnswers({ step, view }: { step: PublicStep; view: PeerView }) {
  if (step.type === "choice" || step.type === "review") {
    const stat = view.stats[step.id];
    if (!stat || stat.count === 0) return null;
    return (
      <p className="peer-stat">
        其他 {stat.count} 人在這一步的平均得分：{Math.round((stat.average ?? 0) * 100)} 分
      </p>
    );
  }
  const answers = view.people.filter((p) => p.answers[step.id] !== undefined);
  if (answers.length === 0) return null;
  return (
    <details className="peer-answers">
      <summary>看看別人怎麼答（{answers.length} 人）</summary>
      {answers.map((p) => (
        <div key={p.name + p.submittedAt} className="peer-answer">
          <div className="peer-name">{p.name}</div>
          <PeerAnswer step={step} answer={p.answers[step.id]} />
        </div>
      ))}
    </details>
  );
}

function PeerAnswer({ step, answer }: { step: PublicStep; answer: unknown }) {
  if (step.type === "order") {
    const texts = new Map(step.items.map((i) => [i.id, i.text]));
    return (
      <ol className="peer-order">
        {((answer as { order?: string[] }).order ?? []).map((id) => (
          <li key={id}>{texts.get(id) ?? id}</li>
        ))}
      </ol>
    );
  }
  const text = step.type === "cli" ? (answer as { pasted?: string }).pasted : (answer as { text?: string }).text;
  return <pre className={`peer-text${step.type === "cli" ? " mono" : ""}`}>{text ?? ""}</pre>;
}
