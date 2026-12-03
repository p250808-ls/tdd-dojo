// 檢查 content/exercises 裡的所有題目；有問題時列出並以非 0 結束
import { join } from "node:path";
import { ExerciseError } from "../src/engine/exercise.js";
import { loadExercises } from "../src/engine/load.js";

const dir = join(import.meta.dirname, "../content/exercises");
try {
  const exercises = await loadExercises(dir);
  for (const e of exercises) console.log(`✓ ${e.id}（${e.steps.length} 步）${e.title}`);
  console.log(`共 ${exercises.length} 題，格式都正確。`);
} catch (error) {
  if (!(error instanceof ExerciseError)) throw error;
  console.error("題目有問題：");
  for (const p of error.problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}
