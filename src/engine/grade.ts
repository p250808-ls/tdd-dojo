import { AnswerError } from "./answer-error.js";
export interface OrderRule {
  before: string;
  after: string;
}

export interface RuleResult extends OrderRule {
  ok: boolean;
}

export interface OrderGrade {
  score: number;
  results: RuleResult[];
}

/** 排序題判分：符合的「A 要在 B 前面」規則數 ÷ 規則總數 */
export function gradeOrder(itemIds: string[], rules: OrderRule[], answer: string[]): OrderGrade {
  assertPermutation(itemIds, answer);
  const position = new Map(answer.map((id, index) => [id, index]));
  const results = rules.map((rule) => ({
    ...rule,
    ok: position.get(rule.before)! < position.get(rule.after)!,
  }));
  const passed = results.filter((r) => r.ok).length;
  return { score: passed / rules.length, results };
}

function assertPermutation(itemIds: string[], answer: string[]): void {
  const expected = new Set(itemIds);
  const given = new Set(answer);
  const same =
    answer.length === itemIds.length &&
    given.size === answer.length &&
    answer.every((id) => expected.has(id));
  if (!same) throw new AnswerError("答案必須剛好包含每個項目一次");
}

export interface ChoiceOption {
  id: string;
  correct: boolean;
}

/**
 * 選擇題（含審查 AI 題）判分。
 * 單選：選對 1 分，選錯 0 分。
 * 複選：選對的正確項目 ÷ 正確項目總數，減去選到的錯誤項目 ÷ 錯誤項目總數，最低 0 分。
 */
export function gradeChoice(options: ChoiceOption[], multiple: boolean, selected: string[]): number {
  const byId = new Map(options.map((o) => [o.id, o]));
  const seen = new Set<string>();
  for (const id of selected) {
    if (!byId.has(id)) throw new AnswerError(`選項不存在：${id}`);
    if (seen.has(id)) throw new AnswerError(`選項重複：${id}`);
    seen.add(id);
  }

  if (!multiple) {
    if (selected.length !== 1) throw new AnswerError("單選題只能選一個");
    return byId.get(selected[0]!)!.correct ? 1 : 0;
  }

  const correctCount = options.filter((o) => o.correct).length;
  const wrongCount = options.length - correctCount;
  const hits = selected.filter((id) => byId.get(id)!.correct).length;
  const misses = selected.length - hits;
  const penalty = wrongCount === 0 ? 0 : misses / wrongCount;
  return Math.max(0, hits / correctCount - penalty);
}

/**
 * 題目總分：計分步驟（排序、選擇、審查）分數的平均，換成 0～100，四捨五入到小數 2 位。
 * 沒有計分步驟的題目（例如 CLI 實戰）回傳 null。
 */
export function totalScore(stepScores: number[]): number | null {
  if (stepScores.length === 0) return null;
  const average = stepScores.reduce((sum, s) => sum + s, 0) / stepScores.length;
  return Math.round(average * 10000) / 100;
}
