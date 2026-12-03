import { useState } from "react";
import { ApiError, type PublicExercise, fetchExercise, submitAnswer } from "../api.js";
import { Markdown } from "../Markdown.js";
import {
  type Attempt,
  type ExerciseRef,
  type Progress,
  currentStepIndex,
  finishAttempt,
  latestAttempt,
  recordSubmission,
  saveDraft,
  setSelfCheck,
  startAttempt,
} from "../progress.js";
import { initialAnswer, isReady } from "../steps/answers.js";
import { StepFeedbackView } from "../steps/StepFeedbackView.js";
import { StepInput } from "../steps/StepInput.js";
import { newAttemptInit, useAsync } from "../useAsync.js";
import { hrefFor, navigate } from "../useRoute.js";

type Update = (change: (p: Progress) => Progress) => void;

export function ExercisePage({ id, progress, update }: { id: string; progress: Progress; update: Update }) {
  const attempt = latestAttempt(progress, id);
  const seed = attempt?.status === "in_progress" ? attempt.seed : 0;
  const state = useAsync(() => fetchExercise(id, seed), [id, seed]);

  if (state.status === "loading") return <p className="muted">載入中…</p>;
  if (state.status === "error") return <p className="error">{state.error.message}</p>;

  const exercise = state.data;
  const ref: ExerciseRef = { id, version: exercise.version, stepIds: exercise.steps.map((s) => s.id) };
  const start = () => update((p) => startAttempt(p, ref, newAttemptInit()));

  if (!attempt || attempt.status === "submitted" || attempt.exerciseVersion !== exercise.version) {
    return <Intro exercise={exercise} attempt={attempt} onStart={start} />;
  }
  return <Workspace exercise={exercise} attempt={attempt} exerciseRef={ref} update={update} onRestart={start} />;
}

function Intro({ exercise, attempt, onStart }: { exercise: PublicExercise; attempt?: Attempt; onStart: () => void }) {
  const outdated = attempt?.status === "in_progress";
  return (
    <div className="intro-page">
      <a href={hrefFor({ page: "list" })} className="back">
        ← 題目列表
      </a>
      <h1>{exercise.title}</h1>
      <p className="lead">{exercise.summary}</p>
      <div className="requirement">
        <h2>需求</h2>
        <Markdown>{exercise.requirement}</Markdown>
      </div>
      <ul className="intro-notes">
        <li>共 {exercise.steps.length} 步，約 {exercise.minutes} 分鐘，中途離開下次會從同一步繼續。</li>
        <li>每一步交出後才看得到參考答案，交出後就不能修改。</li>
      </ul>
      {outdated && <p className="status-outdated">這題的內容已經更新，之前的作答無法繼續，請重新開始。</p>}
      <div className="actions">
        <button type="button" className="primary" onClick={onStart}>
          {attempt ? "重新開始" : "開始作答"}
        </button>
        {attempt?.status === "submitted" && (
          <a className="button" href={hrefFor({ page: "review", id: exercise.id })}>
            看上次的回顧
          </a>
        )}
      </div>
    </div>
  );
}

function Workspace({
  exercise,
  attempt,
  exerciseRef,
  update,
  onRestart,
}: {
  exercise: PublicExercise;
  attempt: Attempt;
  exerciseRef: ExerciseRef;
  update: Update;
  onRestart: () => void;
}) {
  const current = currentStepIndex(attempt, exerciseRef);
  const allDone = current === exercise.steps.length;
  const [viewIndex, setViewIndex] = useState(Math.min(current, exercise.steps.length - 1));
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [showRequirement, setShowRequirement] = useState(false);

  const step = exercise.steps[viewIndex]!;
  const record = attempt.steps[step.id];
  const answer = record?.answer ?? initialAnswer(step);
  const submitted = record?.submitted ?? false;

  const goTo = (index: number) => {
    setViewIndex(index);
    setConfirming(false);
    setError(null);
    window.scrollTo(0, 0);
  };

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      const feedback = await submitAnswer(exercise.id, step.id, exercise.version, answer);
      update((p) => recordSubmission(p, attempt.id, step.id, answer, feedback));
      setConfirming(false);
    } catch (e) {
      setError(e as Error);
    } finally {
      setSending(false);
    }
  };

  const finish = () => {
    update((p) => finishAttempt(p, attempt.id, exerciseRef, new Date().toISOString()));
    navigate({ page: "review", id: exercise.id });
  };

  return (
    <div className="workspace">
      <div className="workspace-head">
        <a href={hrefFor({ page: "list" })} className="back">
          ← 題目列表
        </a>
        <h1>{exercise.title}</h1>
        <Stepper exercise={exercise} attempt={attempt} viewIndex={viewIndex} current={current} onSelect={goTo} />
      </div>

      <div className="workspace-body">
        <aside className={`requirement sticky${showRequirement ? " open" : ""}`}>
          <button type="button" className="requirement-toggle" onClick={() => setShowRequirement((v) => !v)}>
            需求 {showRequirement ? "▲" : "▼"}
          </button>
          <div className="requirement-content">
            <h2>需求</h2>
            <Markdown>{exercise.requirement}</Markdown>
          </div>
        </aside>

        <section className="step-card" data-step={step.id}>
          <div className="step-label">
            第 {viewIndex + 1} 步／共 {exercise.steps.length} 步
          </div>
          <h2>{step.title}</h2>
          <Markdown>{step.prompt}</Markdown>

          <StepInput
            step={step}
            answer={answer}
            locked={submitted}
            onChange={(a) => update((p) => saveDraft(p, attempt.id, step.id, a))}
          />

          {!submitted && (
            <div className="submit-area">
              {!confirming ? (
                <button
                  type="button"
                  className="primary"
                  disabled={!isReady(step, answer)}
                  onClick={() => setConfirming(true)}
                >
                  交出這一步
                </button>
              ) : (
                <div className="confirm">
                  <span>交出後就看得到參考答案，不能再修改。確定嗎？</span>
                  <button type="button" className="primary" disabled={sending} onClick={submit}>
                    {sending ? "送出中…" : "確定交出"}
                  </button>
                  <button type="button" onClick={() => setConfirming(false)}>
                    再想想
                  </button>
                </div>
              )}
              {error && (
                <div className="error">
                  {error.message}
                  {error instanceof ApiError && error.status === 409 && (
                    <button type="button" onClick={onRestart}>
                      重新開始
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {submitted && record?.feedback && (
            <>
              <StepFeedbackView
                step={step}
                feedback={record.feedback}
                selfCheck={record.selfCheck}
                onSelfCheck={(c) => update((p) => setSelfCheck(p, attempt.id, step.id, c))}
              />
              <div className="next-area">
                {viewIndex < exercise.steps.length - 1 ? (
                  <button type="button" className="primary" onClick={() => goTo(Math.min(viewIndex + 1, current))}>
                    {viewIndex + 1 < current ? "看下一步" : "下一步 →"}
                  </button>
                ) : (
                  allDone && (
                    <button type="button" className="primary" onClick={finish}>
                      交卷
                    </button>
                  )
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function Stepper(props: {
  exercise: PublicExercise;
  attempt: Attempt;
  viewIndex: number;
  current: number;
  onSelect: (index: number) => void;
}) {
  return (
    <ol className="stepper" aria-label="步驟">
      {props.exercise.steps.map((s, i) => {
        const done = props.attempt.steps[s.id]?.submitted ?? false;
        const reachable = i <= props.current;
        return (
          <li key={s.id}>
            <button
              type="button"
              className={`${done ? "done" : ""}${i === props.viewIndex ? " active" : ""}`}
              disabled={!reachable}
              onClick={() => props.onSelect(i)}
              title={s.title}
              aria-current={i === props.viewIndex ? "step" : undefined}
            >
              <span className="dot">{done ? "✓" : i + 1}</span>
              <span className="stepper-title">{s.title}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
