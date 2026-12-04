import { z } from "zod";
import { STAGE_IDS } from "./stages.js";

z.config(z.locales.zhTW());

/** 題目格式（見 docs/01_題目格式.md） */

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "只能用小寫英文、數字和連字號");
const text = z.string().min(1);

const option = z.strictObject({
  id,
  text,
  correct: z.boolean(),
  why: z.string(),
});

/** 開發流程的階段（見 stages.ts），作答時畫面上方的流程圖會標出來 */
const stage = z.enum(STAGE_IDS).optional();

const stepBase = {
  id,
  title: text,
  prompt: text,
  stage,
};

const textStep = z.strictObject({
  ...stepBase,
  type: z.literal("text"),
  placeholder: z.string().optional(),
  reference: text,
  checklist: z.array(text).min(1),
});

const orderStep = z.strictObject({
  ...stepBase,
  type: z.literal("order"),
  items: z.array(z.strictObject({ id, text })).min(2),
  rules: z.array(z.strictObject({ before: id, after: id, why: text })).min(1),
  reference: text,
});

const choiceStep = z.strictObject({
  ...stepBase,
  type: z.literal("choice"),
  multiple: z.boolean().default(false),
  options: z.array(option).min(2),
});

const reviewStep = z.strictObject({
  ...stepBase,
  type: z.literal("review"),
  ai_output: text,
  options: z.array(option).min(2),
});

const cliStep = z.strictObject({
  ...stepBase,
  type: z.literal("cli"),
  starter_prompt: text,
  paste_label: text,
  checklist: z.array(text).min(1),
});

const step = z.discriminatedUnion("type", [textStep, orderStep, choiceStep, reviewStep, cliStep]);

/** 單元：start（先看全貌）、tdd（TDD 基礎，沒寫就是這個）、ux（從畫面到測試） */
export const UNITS = ["start", "tdd", "ux"] as const;
export type Unit = (typeof UNITS)[number];

const exerciseSchema = z.strictObject({
  id,
  unit: z.enum(UNITS).optional(),
  /** 整題的階段（步驟沒標時用這個） */
  stage,
  version: z.int().min(1),
  title: text,
  level: z.int().min(1).max(3),
  minutes: z.int().min(1),
  cli: z.boolean().optional(),
  skills: z.array(text).min(1),
  summary: text,
  requirement: text,
  goal: text,
  outcomes: z.array(text).min(1),
  steps: z.array(step).min(1),
});

export type Exercise = z.infer<typeof exerciseSchema>;
export type Step = Exercise["steps"][number];
export type StepOf<T extends Step["type"]> = Extract<Step, { type: T }>;

export class ExerciseError extends Error {
  constructor(public readonly problems: string[]) {
    super(problems.join("\n"));
    this.name = "ExerciseError";
  }
}

/** 驗證一題的內容；格式不對時丟出 ExerciseError，列出所有問題 */
export function parseExercise(data: unknown): Exercise {
  const result = exerciseSchema.safeParse(data);
  if (!result.success) {
    throw new ExerciseError(result.error.issues.map(describeIssue));
  }
  const problems = checkRelations(result.data);
  if (problems.length > 0) throw new ExerciseError(problems);
  return result.data;
}

function describeIssue(issue: z.core.$ZodIssue): string {
  const path = issue.path.join(".") || "(題目)";
  if (issue.code === "unrecognized_keys") {
    return `${path}：不認得的欄位 ${issue.keys.join(", ")}`;
  }
  return `${path}：${issue.message}`;
}

/** 檢查 schema 管不到的部分：id 重複、規則參照、正確選項的數量 */
function checkRelations(exercise: Exercise): string[] {
  const problems: string[] = [];

  for (const dup of duplicates(exercise.steps.map((s) => s.id))) {
    problems.push(`步驟 id 重複：${dup}`);
  }

  for (const s of exercise.steps) {
    if (s.type === "order") {
      const itemIds = s.items.map((i) => i.id);
      for (const dup of duplicates(itemIds)) problems.push(`步驟 ${s.id}：項目 id 重複：${dup}`);
      const known = new Set(itemIds);
      for (const rule of s.rules) {
        for (const ref of [rule.before, rule.after]) {
          if (!known.has(ref)) problems.push(`步驟 ${s.id}：規則指到不存在的項目 ${ref}`);
        }
      }
    }

    if (s.type === "choice" || s.type === "review") {
      for (const dup of duplicates(s.options.map((o) => o.id))) {
        problems.push(`步驟 ${s.id}：選項 id 重複：${dup}`);
      }
      const correctCount = s.options.filter((o) => o.correct).length;
      const single = s.type === "choice" && !s.multiple;
      if (single && correctCount !== 1) {
        problems.push(`步驟 ${s.id}：單選題必須剛好有一個正確選項`);
      } else if (!single && correctCount === 0) {
        problems.push(`步驟 ${s.id}：至少要有一個正確選項`);
      }
    }
  }

  return problems;
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const v of values) {
    if (seen.has(v)) dups.add(v);
    seen.add(v);
  }
  return [...dups];
}
