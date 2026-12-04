import type { Attempt, ExerciseStatus, Progress } from "../engine/progress.js";
import type { PublicExercise } from "../engine/public.js";
import type { StepFeedback } from "../engine/submit.js";
import type { PeerView } from "../server/peers.js";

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
  /** 「先看全貌」或「從畫面到測試」單元；沒有就是 TDD 基礎 */
  unit?: "start" | "ux";
}

export interface Me {
  email: string;
  name: string;
  isAdmin: boolean;
  /** 訪客試用（匿名登入） */
  isGuest?: boolean;
}

export interface AllowedEmail {
  email: string;
  addedBy: string;
  createdAt: string;
}

export interface AdminProgress {
  exercises: { id: string; title: string; stepCount: number }[];
  people: {
    name: string;
    email: string;
    lastLoginAt: string;
    allowed: boolean;
    isAdmin: boolean;
    statuses: Record<string, ExerciseStatus>;
  }[];
  /** 試用過的訪客人數（訪客不列在表裡） */
  guests: number;
}

export type { Attempt, PeerView, Progress, PublicExercise, StepFeedback };
export type PublicStep = PublicExercise["steps"][number];

/** API 回傳的錯誤；401 要重新登入、403 沒有權限、409 違反作答規則或題目已改版 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let getToken: () => Promise<string> = async () => "";
let onUnauthorized: () => void = () => {};

/** 登入後由 App 設定：怎麼取得 token、token 失效時怎麼處理 */
export function configureApi(options: { token: () => Promise<string>; onUnauthorized: () => void }): void {
  getToken = options.token;
  onUnauthorized = options.onUnauthorized;
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { authorization: `Bearer ${await getToken()}` };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(path, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 401) onUnauthorized();
  if (!res.ok) throw new ApiError(res.status, body.error ?? `發生錯誤（${res.status}）`);
  return body as T;
}

const enc = encodeURIComponent;

export const api = {
  me: () => request<Me>("/api/me"),
  intro: (unit: "start" | "tdd" | "ux" = "tdd") => request<{ markdown: string }>(`/api/intro?unit=${unit}`),
  guide: () => request<{ markdown: string }>("/api/guide"),
  about: () => request<{ markdown: string }>("/api/about"),
  exercises: () => request<ExerciseSummary[]>("/api/exercises"),
  exercise: (id: string, seed: number) => request<PublicExercise>(`/api/exercises/${enc(id)}?seed=${seed}`),
  peers: (id: string) => request<PeerView>(`/api/exercises/${enc(id)}/peers`),
  progress: () => request<Progress>("/api/progress"),
  start: (exerciseId: string) => request<Attempt>("/api/attempts", { method: "POST", body: { exerciseId } }),
  draft: (attemptId: string, stepId: string, answer: unknown) =>
    request<Attempt>(`/api/attempts/${enc(attemptId)}/steps/${enc(stepId)}/draft`, { method: "PUT", body: { answer } }),
  submit: (attemptId: string, stepId: string, answer: unknown) =>
    request<Attempt>(`/api/attempts/${enc(attemptId)}/steps/${enc(stepId)}/submit`, { method: "POST", body: { answer } }),
  selfCheck: (attemptId: string, stepId: string, checked: number[]) =>
    request<Attempt>(`/api/attempts/${enc(attemptId)}/steps/${enc(stepId)}/self-check`, {
      method: "PUT",
      body: { checked },
    }),
  finish: (attemptId: string) => request<Attempt>(`/api/attempts/${enc(attemptId)}/finish`, { method: "POST" }),
  admin: {
    allowed: () => request<AllowedEmail[]>("/api/admin/allowed"),
    allow: (email: string) => request<AllowedEmail>("/api/admin/allowed", { method: "POST", body: { email } }),
    disallow: (email: string) => request<{ ok: true }>(`/api/admin/allowed/${enc(email)}`, { method: "DELETE" }),
    progress: () => request<AdminProgress>("/api/admin/progress"),
    /** 下載備份檔：回傳檔名和內容 */
    backup: async (): Promise<{ filename: string; blob: Blob }> => {
      const res = await fetch("/api/admin/backup", { headers: { authorization: `Bearer ${await getToken()}` } });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new ApiError(res.status, body.error ?? `下載失敗（${res.status}）`);
      }
      const filename = res.headers.get("content-disposition")?.match(/filename="(.+)"/)?.[1] ?? "tdd-dojo-backup.json";
      return { filename, blob: await res.blob() };
    },
  },
};
