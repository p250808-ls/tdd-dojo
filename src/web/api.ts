import type { PublicExercise } from "../engine/public.js";
import type { StepFeedback } from "../engine/submit.js";

export interface ExerciseSummary {
  id: string;
  version: number;
  title: string;
  level: number;
  minutes: number;
  cli: boolean;
  skills: string[];
  summary: string;
  stepIds: string[];
}

export type { PublicExercise, StepFeedback };
export type PublicStep = PublicExercise["steps"][number];

/** API 回傳的錯誤；status 409 代表題目已改版 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, body.error ?? `發生錯誤（${res.status}）`);
  return body as T;
}

export function fetchExercises(): Promise<ExerciseSummary[]> {
  return request("/api/exercises");
}

export function fetchExercise(id: string, seed: number): Promise<PublicExercise> {
  return request(`/api/exercises/${encodeURIComponent(id)}?seed=${seed}`);
}

export function submitAnswer(id: string, stepId: string, version: number, answer: unknown): Promise<StepFeedback> {
  return request(`/api/exercises/${encodeURIComponent(id)}/steps/${encodeURIComponent(stepId)}/submit`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ version, answer }),
  });
}
