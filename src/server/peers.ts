import type { Exercise } from "../engine/exercise.js";
import type { Peer } from "./store.js";

export interface PeerView {
  people: { name: string; submittedAt: string; score: number | null; answers: Record<string, unknown> }[];
  stats: Record<string, { count: number; average: number | null }>;
}

const SHOWN = new Set(["text", "order", "cli"]);

/** 別人的答案：文字、排序、CLI 列出原文；選擇、找錯題只給整體得分率 */
export function peerView(exercise: Exercise, peers: Peer[]): PeerView {
  const people = peers.map(({ name, attempt }) => {
    const answers: Record<string, unknown> = {};
    for (const step of exercise.steps) {
      const record = attempt.steps[step.id];
      if (SHOWN.has(step.type) && record?.submitted) answers[step.id] = record.answer;
    }
    return { name, submittedAt: attempt.submittedAt!, score: attempt.score ?? null, answers };
  });

  const stats: PeerView["stats"] = {};
  for (const step of exercise.steps) {
    if (step.type !== "choice" && step.type !== "review") continue;
    const scores = peers
      .map((p) => p.attempt.steps[step.id]?.feedback?.score)
      .filter((s): s is number => typeof s === "number");
    const average = scores.length === 0 ? null : scores.reduce((a, b) => a + b, 0) / scores.length;
    stats[step.id] = { count: scores.length, average };
  }
  return { people, stats };
}
