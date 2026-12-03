import { totalScore } from "./grade.js";
import type { StepFeedback } from "./submit.js";

/** 作答進度的規則：前端顯示和後端存資料庫都用同一套 */

/** 違反作答規則（例如修改已交出的步驟）；API 回 409 */
export class ProgressError extends Error {}

export interface StepRecord {
  answer: unknown;
  submitted: boolean;
  feedback?: StepFeedback;
  selfCheck: number[];
}

export interface Attempt {
  id: string;
  exerciseId: string;
  exerciseVersion: number;
  seed: number;
  status: "in_progress" | "submitted";
  startedAt: string;
  submittedAt?: string;
  score?: number | null;
  steps: Record<string, StepRecord>;
}

export interface Progress {
  version: 1;
  attempts: Attempt[];
}

export interface ExerciseRef {
  id: string;
  version: number;
  stepIds: string[];
}

export type ExerciseStatus =
  | { state: "not_started" }
  | { state: "in_progress"; stepIndex: number }
  | { state: "outdated" }
  | { state: "submitted"; score: number | null; submittedAt: string };

export function emptyProgress(): Progress {
  return { version: 1, attempts: [] };
}

/** 這題最新的一筆作答 */
export function latestAttempt(progress: Progress, exerciseId: string): Attempt | undefined {
  return progress.attempts.findLast((a) => a.exerciseId === exerciseId);
}

/** 開始作答；這題已有同版本的作答中紀錄時拒絕（舊版本的可以直接重新開始） */
export function startAttempt(
  progress: Progress,
  exercise: ExerciseRef,
  init: { id: string; seed: number; now: string },
): Progress {
  const latest = latestAttempt(progress, exercise.id);
  if (latest?.status === "in_progress" && latest.exerciseVersion === exercise.version) {
    throw new ProgressError("這題已經在作答中");
  }
  const attempt: Attempt = {
    id: init.id,
    exerciseId: exercise.id,
    exerciseVersion: exercise.version,
    seed: init.seed,
    status: "in_progress",
    startedAt: init.now,
    steps: {},
  };
  return { ...progress, attempts: [...progress.attempts, attempt] };
}

export function saveDraft(progress: Progress, attemptId: string, stepId: string, answer: unknown): Progress {
  return updateStep(progress, attemptId, stepId, (record) => {
    if (record.submitted) throw new ProgressError("這一步已經交出");
    return { ...record, answer };
  });
}

export function recordSubmission(
  progress: Progress,
  attemptId: string,
  stepId: string,
  answer: unknown,
  feedback: StepFeedback,
): Progress {
  return updateStep(progress, attemptId, stepId, (record) => {
    if (record.submitted) throw new ProgressError("這一步已經交出");
    return { ...record, answer, submitted: true, feedback };
  });
}

/** 檢查清單勾了哪幾項（編號從 0 開始）；交出後才能勾，交卷後也可以補勾 */
export function setSelfCheck(progress: Progress, attemptId: string, stepId: string, checked: number[]): Progress {
  return updateStep(progress, attemptId, stepId, (record) => {
    if (!record.submitted) throw new ProgressError("交出後才能自評");
    return { ...record, selfCheck: [...new Set(checked)].sort((a, b) => a - b) };
  });
}

/** 交卷：每一步都交出後才可以；總分只算有分數的步驟 */
export function finishAttempt(progress: Progress, attemptId: string, exercise: ExerciseRef, now: string): Progress {
  return updateAttempt(progress, attemptId, (attempt) => {
    if (currentStepIndex(attempt, exercise) < exercise.stepIds.length) throw new ProgressError("還有步驟沒有交出");
    const scores = exercise.stepIds
      .map((id) => attempt.steps[id]?.feedback?.score)
      .filter((s): s is number => typeof s === "number");
    return { ...attempt, status: "submitted", submittedAt: now, score: totalScore(scores) };
  });
}

export function exerciseStatus(progress: Progress, exercise: ExerciseRef): ExerciseStatus {
  const latest = latestAttempt(progress, exercise.id);
  if (!latest) return { state: "not_started" };
  if (latest.status === "submitted") {
    return { state: "submitted", score: latest.score ?? null, submittedAt: latest.submittedAt! };
  }
  if (latest.exerciseVersion !== exercise.version) return { state: "outdated" };
  return { state: "in_progress", stepIndex: currentStepIndex(latest, exercise) };
}

/** 第一個還沒交出的步驟；全部交出時等於步驟數 */
export function currentStepIndex(attempt: Attempt, exercise: ExerciseRef): number {
  const index = exercise.stepIds.findIndex((id) => !attempt.steps[id]?.submitted);
  return index === -1 ? exercise.stepIds.length : index;
}

/** 從 localStorage 讀回來；沒有資料或格式不對就回傳空的進度 */
export function parseProgress(raw: string | null): Progress {
  if (raw === null) return emptyProgress();
  try {
    const data = JSON.parse(raw) as Partial<Progress>;
    if (data.version === 1 && Array.isArray(data.attempts)) return data as Progress;
  } catch {
    // 資料壞掉就當作沒有
  }
  return emptyProgress();
}

function updateAttempt(progress: Progress, attemptId: string, change: (a: Attempt) => Attempt): Progress {
  const index = progress.attempts.findIndex((a) => a.id === attemptId);
  if (index === -1) throw new ProgressError("找不到這次作答");
  const attempts = [...progress.attempts];
  attempts[index] = change(attempts[index]!);
  return { ...progress, attempts };
}

function updateStep(
  progress: Progress,
  attemptId: string,
  stepId: string,
  change: (r: StepRecord) => StepRecord,
): Progress {
  return updateAttempt(progress, attemptId, (attempt) => {
    const record = attempt.steps[stepId] ?? { answer: undefined, submitted: false, selfCheck: [] };
    return { ...attempt, steps: { ...attempt.steps, [stepId]: change(record) } };
  });
}

/** 用伺服器回傳的作答更新進度：同 id 換掉；新的加在最後，並拿掉同一題其他作答中的紀錄 */
export function replaceAttempt(progress: Progress, attempt: Attempt): Progress {
  if (progress.attempts.some((a) => a.id === attempt.id)) {
    return { ...progress, attempts: progress.attempts.map((a) => (a.id === attempt.id ? attempt : a)) };
  }
  const others = progress.attempts.filter((a) => !(a.exerciseId === attempt.exerciseId && a.status === "in_progress"));
  return { ...progress, attempts: [...others, attempt] };
}
