import { fetchExercise } from "../api.js";
import { Markdown } from "../Markdown.js";
import { type Progress, latestAttempt, setSelfCheck, startAttempt } from "../progress.js";
import { StepFeedbackView } from "../steps/StepFeedbackView.js";
import { StepInput } from "../steps/StepInput.js";
import { formatTime, newAttemptInit, useAsync } from "../useAsync.js";
import { hrefFor, navigate } from "../useRoute.js";

type Update = (change: (p: Progress) => Progress) => void;

export function ReviewPage({ id, progress, update }: { id: string; progress: Progress; update: Update }) {
  const attempt = [...progress.attempts].reverse().find((a) => a.exerciseId === id && a.status === "submitted");
  const state = useAsync(() => fetchExercise(id, attempt?.seed ?? 0), [id, attempt?.seed]);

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
  const restart = () => {
    const latest = latestAttempt(progress, id);
    if (latest?.status !== "in_progress" || latest.exerciseVersion !== exercise.version) {
      update((p) =>
        startAttempt(p, { id, version: exercise.version, stepIds: exercise.steps.map((s) => s.id) }, newAttemptInit()),
      );
    }
    navigate({ page: "exercise", id });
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
        <div className="actions">
          <button type="button" className="primary" onClick={restart}>
            重新練習這題
          </button>
        </div>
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
              onSelfCheck={(c) => update((p) => setSelfCheck(p, attempt.id, step.id, c))}
            />
          </section>
        );
      })}

      <section className="others">
        <h2>看看別人怎麼答</h2>
        <p className="muted">登入功能上線後（階段 3），交卷後就看得到同學、同事的答案。</p>
      </section>
    </div>
  );
}
