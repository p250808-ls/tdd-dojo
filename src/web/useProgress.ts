import { useCallback, useState } from "react";
import { type Progress, parseProgress } from "./progress.js";

const KEY = "tdd-dojo:progress";

/** 作答進度：存在 localStorage，每次變更立刻寫回 */
export function useProgress(): [Progress, (change: (p: Progress) => Progress) => void] {
  const [progress, setProgress] = useState(() => parseProgress(localStorage.getItem(KEY)));
  const update = useCallback((change: (p: Progress) => Progress) => {
    setProgress((current) => {
      const next = change(current);
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  return [progress, update];
}
