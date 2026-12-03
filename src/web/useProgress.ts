import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Attempt, type Progress, replaceAttempt, saveDraft, setSelfCheck } from "../engine/progress.js";
import { api } from "./api.js";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

export interface ProgressActions {
  start(exerciseId: string): Promise<void>;
  /** 暫存草稿：畫面立刻更新，停止輸入一下子後才存到伺服器 */
  draft(attempt: Attempt, stepId: string, answer: unknown): void;
  submit(attempt: Attempt, stepId: string, answer: unknown): Promise<void>;
  selfCheck(attempt: Attempt, stepId: string, checked: number[]): void;
  finish(attempt: Attempt): Promise<void>;
}

export type ProgressState =
  | { status: "loading" }
  | { status: "error"; error: Error }
  | { status: "done"; progress: Progress; saveStatus: SaveStatus; actions: ProgressActions };

const DRAFT_DELAY_MS = 600;

/** 作答進度：從伺服器讀取，所有修改依序送到伺服器 */
export function useProgress(): ProgressState {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const drafts = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; send: () => void }>());

  useEffect(() => {
    api.progress().then(setProgress, setLoadError);
  }, []);

  /** 依序送出，避免草稿比交出晚到 */
  const enqueue = useCallback(<T,>(send: () => Promise<T>): Promise<T> => {
    const result = queue.current.then(send, send);
    queue.current = result.catch(() => {});
    return result;
  }, []);

  const apply = useCallback((attempt: Attempt) => setProgress((p) => p && replaceAttempt(p, attempt)), []);

  const cancelDraft = useCallback((key: string) => {
    const pending = drafts.current.get(key);
    if (pending) clearTimeout(pending.timer);
    drafts.current.delete(key);
  }, []);

  const flushDrafts = useCallback(() => {
    for (const [key, pending] of drafts.current) {
      clearTimeout(pending.timer);
      drafts.current.delete(key);
      pending.send();
    }
  }, []);

  // 切到別的分頁或關掉時，馬上把還沒存的草稿送出去
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && flushDrafts();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flushDrafts);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flushDrafts);
    };
  }, [flushDrafts]);

  const actions = useMemo<ProgressActions>(
    () => ({
      async start(exerciseId) {
        apply(await enqueue(() => api.start(exerciseId)));
      },
      draft(attempt, stepId, answer) {
        setProgress((p) => {
          try {
            return p && saveDraft(p, attempt.id, stepId, answer);
          } catch {
            return p;
          }
        });
        const key = `${attempt.id}/${stepId}`;
        cancelDraft(key);
        setSaveStatus("saving");
        const send = () => {
          enqueue(() => api.draft(attempt.id, stepId, answer)).then(
            () => drafts.current.size === 0 && setSaveStatus("saved"),
            () => setSaveStatus("error"),
          );
        };
        drafts.current.set(key, { timer: setTimeout(() => (drafts.current.delete(key), send()), DRAFT_DELAY_MS), send });
      },
      async submit(attempt, stepId, answer) {
        cancelDraft(`${attempt.id}/${stepId}`);
        apply(await enqueue(() => api.submit(attempt.id, stepId, answer)));
        setSaveStatus("idle");
      },
      selfCheck(attempt, stepId, checked) {
        setProgress((p) => p && setSelfCheck(p, attempt.id, stepId, checked));
        enqueue(() => api.selfCheck(attempt.id, stepId, checked)).then(apply, () => setSaveStatus("error"));
      },
      async finish(attempt) {
        flushDrafts();
        apply(await enqueue(() => api.finish(attempt.id)));
      },
    }),
    [apply, cancelDraft, enqueue, flushDrafts],
  );

  if (loadError) return { status: "error", error: loadError };
  if (!progress) return { status: "loading" };
  return { status: "done", progress, saveStatus, actions };
}
