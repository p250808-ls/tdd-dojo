import { useState } from "react";
import { ApiError, type PublicExercise, api } from "../api.js";
import { Markdown } from "../Markdown.js";
import { StageMap } from "../StageMap.js";
import type { StageId } from "../../engine/stages.js";
import { type Attempt, type ExerciseRef, type Progress, currentStepIndex, latestAttempt } from "../../engine/progress.js";
import { initialAnswer, isReady } from "../steps/answers.js";
import { StepFeedbackView } from "../steps/StepFeedbackView.js";
import { StepInput } from "../steps/StepInput.js";
import { useAsync } from "../useAsync.js";
import type { ProgressActions, SaveStatus } from "../useProgress.js";
import { hrefFor, navigate } from "../useRoute.js";

interface Props {
  id: string;
  progress: Progress;
  actions: ProgressActions;
  saveStatus: SaveStatus;
}

export function ExercisePage({ id, progress, actions, saveStatus }: Props) {
  const attempt = latestAttempt(progress, id);
  const seed = attempt?.status === "in_progress" ? attempt.seed : 0;
  const state = useAsync(() => api.exercise(id, seed), [id, seed]);

  if (state.status === "loading") return <p className="muted">載入中…</p>;
  if (state.status === "error") return <p className="error">{state.error.message}</p>;

  const exercise = state.data;
  const ref: ExerciseRef = { id, version: exercise.version, stepIds: exercise.steps.map((s) => s.id) };
  const start = () => actions.start(id);

  if (!attempt || attempt.status === "submitted" || attempt.exerciseVersion !== exercise.version) {
    const beginner = !progress.attempts.some((a) => a.status === "submitted");
    return <Intro exercise={exercise} attempt={attempt} beginner={beginner} onStart={start} />;
  }
  return (
    <Workspace
      exercise={exercise}
      attempt={attempt}
      exerciseRef={ref}
      actions={actions}
      saveStatus={saveStatus}
      onRestart={start}
    />
  );
}

function Intro({
  exercise,
  attempt,
  beginner,
  onStart,
}: {
  exercise: PublicExercise;
  attempt?: Attempt;
  /** 還沒交過任何一題：「什麼是 TDD」預設展開 */
  beginner: boolean;
  onStart: () => Promise<void>;
}) {
  const outdated = attempt?.status === "in_progress";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    setBusy(true);
    setError(null);
    onStart().catch((e: Error) => {
      setError(e.message);
      setBusy(false);
    });
  };
  return (
    <div className="intro-page">
      <a href={hrefFor({ page: "list" })} className="back">
        ← 題目列表
      </a>
      <h1>{exercise.title}</h1>
      <p className="lead">{exercise.summary}</p>
      <section className="goal-box" aria-label="訓練目的">
        <h2>這題的訓練目的</h2>
        <p>{exercise.goal}</p>
        <h3>做完這題，你能夠…</h3>
        <ul className="outcomes">
          {exercise.outcomes.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
      </section>
      {coveredStages(exercise).length > 0 && (
        <section className="stage-section">
          <h2>這題在整個開發流程的位置</h2>
          <StageMap covered={coveredStages(exercise)} />
        </section>
      )}
      <UnitIntro unit={exercise.unit ?? "tdd"} open={beginner} />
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
        <button type="button" className="primary" disabled={busy} onClick={start}>
          {attempt ? "重新開始" : "開始作答"}
        </button>
        {attempt?.status === "submitted" && (
          <a className="button" href={hrefFor({ page: "review", id: exercise.id })}>
            看上次的回顧
          </a>
        )}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function Workspace({
  exercise,
  attempt,
  exerciseRef,
  actions,
  saveStatus,
  onRestart,
}: {
  exercise: PublicExercise;
  attempt: Attempt;
  exerciseRef: ExerciseRef;
  actions: ProgressActions;
  saveStatus: SaveStatus;
  onRestart: () => Promise<void>;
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
      await actions.submit(attempt, step.id, answer);
      setConfirming(false);
    } catch (e) {
      setError(e as Error);
    } finally {
      setSending(false);
    }
  };

  const finish = async () => {
    setSending(true);
    setError(null);
    try {
      await actions.finish(attempt);
      navigate({ page: "review", id: exercise.id });
    } catch (e) {
      setError(e as Error);
      setSending(false);
    }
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
          {(step.stage ?? exercise.stage) && <StageMap current={step.stage ?? exercise.stage} />}
          <div className="step-label">
            第 {viewIndex + 1} 步／共 {exercise.steps.length} 步
          </div>
          <h2>{step.title}</h2>
          <Markdown>{step.prompt}</Markdown>

          <StepInput
            step={step}
            answer={answer}
            locked={submitted}
            onChange={(a) => actions.draft(attempt, step.id, a)}
          />
          {!submitted && <SaveIndicator status={saveStatus} />}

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
                    <button type="button" onClick={() => void onRestart()}>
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
                onSelfCheck={(c) => actions.selfCheck(attempt, step.id, c)}
              />
              <div className="next-area">
                {viewIndex < exercise.steps.length - 1 ? (
                  <button type="button" className="primary" onClick={() => goTo(Math.min(viewIndex + 1, current))}>
                    {viewIndex + 1 < current ? "看下一步" : "下一步 →"}
                  </button>
                ) : (
                  allDone && (
                    <button type="button" className="primary" disabled={sending} onClick={finish}>
                      交卷
                    </button>
                  )
                )}
              </div>
              {error && <div className="error">{error.message}</div>}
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

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === "idle") return null;
  const text = { saving: "暫存中…", saved: "已暫存", error: "暫存失敗，請檢查網路" }[status];
  return <div className={`save-status${status === "error" ? " error-text" : ""}`}>{text}</div>;
}

const UNIT_INTRO_TITLES = {
  start: "整套開發流程：UX、UI、程式是什麼關係？TDD 用在哪裡？",
  tdd: "什麼是 TDD？這個網站要練什麼？",
  ux: "UX、UI、程式是什麼關係？畫面和 TDD 怎麼接起來？",
};

/** 單元共用的說明：TDD 基礎是 content/tdd-intro.md，從畫面到測試是 content/ux-intro.md */
function UnitIntro({ unit, open }: { unit: "start" | "tdd" | "ux"; open: boolean }) {
  const state = useAsync(() => api.intro(unit), [unit]);
  if (state.status !== "done") return null;
  return (
    <details className="tdd-intro" open={open}>
      <summary>
        {UNIT_INTRO_TITLES[unit]}
        {open ? "" : "（點開複習）"}
      </summary>
      <Markdown>{state.data.markdown}</Markdown>
    </details>
  );
}

/** 這題會練到的階段：每一步標的階段，沒標就用整題的 */
function coveredStages(exercise: PublicExercise): StageId[] {
  const ids = exercise.steps.map((s) => s.stage ?? exercise.stage).filter((id): id is StageId => id !== undefined);
  return [...new Set(ids)];
}
