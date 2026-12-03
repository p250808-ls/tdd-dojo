import type { PublicStep } from "../api.js";

/** 每種步驟的答案格式（和後端 submitStep 的驗證一致） */
export interface TextAnswer {
  text: string;
}
export interface OrderAnswer {
  order: string[];
}
export interface ChoiceAnswer {
  selected: string[];
}
export interface CliAnswer {
  pasted: string;
}

/** 還沒作答時的初始答案；排序題從後端給的（已打亂）順序開始 */
export function initialAnswer(step: PublicStep): unknown {
  switch (step.type) {
    case "text":
      return { text: "" } satisfies TextAnswer;
    case "order":
      return { order: step.items.map((i) => i.id) } satisfies OrderAnswer;
    case "choice":
    case "review":
      return { selected: [] } satisfies ChoiceAnswer;
    case "cli":
      return { pasted: "" } satisfies CliAnswer;
  }
}

/** 答案是否可以交出（避免不小心交出空白） */
export function isReady(step: PublicStep, answer: unknown): boolean {
  switch (step.type) {
    case "text":
      return (answer as TextAnswer).text.trim() !== "";
    case "order":
      return true;
    case "choice":
      return step.multiple || (answer as ChoiceAnswer).selected.length === 1;
    case "review":
      return true;
    case "cli":
      return (answer as CliAnswer).pasted.trim() !== "";
  }
}
