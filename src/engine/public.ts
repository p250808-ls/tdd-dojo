import type { Exercise, Step } from "./exercise.js";
import type { StageId } from "./stages.js";

type StepBase = {
  id: string;
  title: string;
  prompt: string;
  stage?: StageId;
};

type PublicStep = StepBase &
  (
    | { type: "text"; placeholder?: string }
    | { type: "order"; items: { id: string; text: string }[] }
    | { type: "choice"; multiple: boolean; options: PublicOption[] }
    | { type: "review"; ai_output: string; options: PublicOption[] }
    | { type: "cli"; starter_prompt: string; paste_label: string }
  );

interface PublicOption {
  id: string;
  text: string;
}

/** 作答時送到瀏覽器的題目：拿掉參考答案、檢查清單、排序規則、正確選項與說明 */
export type PublicExercise = Omit<Exercise, "steps"> & { steps: PublicStep[] };

/**
 * 轉成可以送到瀏覽器的題目。
 * seed：每次作答固定一個值，讓排序題的項目亂序，但同一次作答每次打開都一樣。
 */
export function toPublicExercise(exercise: Exercise, seed: number): PublicExercise {
  return {
    ...exercise,
    steps: exercise.steps.map((step, index) => toPublicStep(step, seed + index)),
  };
}

function toPublicStep(step: Step, seed: number): PublicStep {
  const base: StepBase = { id: step.id, title: step.title, prompt: step.prompt };
  if (step.stage) base.stage = step.stage;
  switch (step.type) {
    case "text":
      return step.placeholder === undefined
        ? { ...base, type: "text" }
        : { ...base, type: "text", placeholder: step.placeholder };
    case "order":
      return {
        ...base,
        type: "order",
        items: shuffleAwayFromOriginal(step.items, seed).map(({ id, text }) => ({ id, text })),
      };
    case "choice":
      return { ...base, type: "choice", multiple: step.multiple, options: step.options.map(publicOption) };
    case "review":
      return { ...base, type: "review", ai_output: step.ai_output, options: step.options.map(publicOption) };
    case "cli":
      return { ...base, type: "cli", starter_prompt: step.starter_prompt, paste_label: step.paste_label };
  }
}

function publicOption({ id, text }: { id: string; text: string }): PublicOption {
  return { id, text };
}

/** 用固定 seed 洗牌；如果洗完剛好和原本順序一樣，就整排移一格，保證不洩漏原始順序 */
function shuffleAwayFromOriginal<T>(items: T[], seed: number): T[] {
  const random = mulberry32(seed);
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  if (result.every((item, i) => item === items[i])) result.push(result.shift()!);
  return result;
}

/** 簡單、可重現的亂數產生器（同一個 seed 產生同一串亂數） */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
