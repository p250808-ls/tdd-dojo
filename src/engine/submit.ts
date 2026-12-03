import { z } from "zod";
import type { Step } from "./exercise.js";
import { AnswerError } from "./answer-error.js";
import { gradeChoice, gradeOrder } from "./grade.js";

const nonBlank = z.string().refine((s) => s.trim() !== "");

const answerSchemas = {
  text: z.strictObject({ text: nonBlank }),
  order: z.strictObject({ order: z.array(z.string()) }),
  choice: z.strictObject({ selected: z.array(z.string()) }),
  review: z.strictObject({ selected: z.array(z.string()) }),
  cli: z.strictObject({ pasted: nonBlank }),
} as const;

export type StepFeedback =
  | { score: null; reference: string; checklist: string[] }
  | { score: number; results: { before: string; after: string; ok: boolean; why: string }[]; reference: string }
  | { score: number; options: { id: string; correct: boolean; why: string; selected: boolean }[] }
  | { score: null; checklist: string[] };

/** 交出一步：驗證答案格式、判分，回傳交出後才看得到的內容 */
export function submitStep(step: Step, answer: unknown): StepFeedback {
  const parsed = answerSchemas[step.type].safeParse(answer);
  if (!parsed.success) throw new AnswerError("答案格式不正確");
  const data = parsed.data as Record<string, unknown>;

  switch (step.type) {
    case "text":
      return { score: null, reference: step.reference, checklist: step.checklist };

    case "order": {
      const itemIds = step.items.map((i) => i.id);
      const grade = gradeOrder(itemIds, step.rules, data.order as string[]);
      return {
        score: grade.score,
        results: grade.results.map((r, i) => ({ before: r.before, after: r.after, ok: r.ok, why: step.rules[i]!.why })),
        reference: step.reference,
      };
    }

    case "choice":
    case "review": {
      const selected = data.selected as string[];
      const multiple = step.type === "review" || step.multiple;
      return {
        score: gradeChoice(step.options, multiple, selected),
        options: step.options.map((o) => ({
          id: o.id,
          correct: o.correct,
          why: o.why,
          selected: selected.includes(o.id),
        })),
      };
    }

    case "cli":
      return { score: null, checklist: step.checklist };
  }
}
