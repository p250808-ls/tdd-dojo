import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { type Exercise, ExerciseError, parseExercise } from "./exercise.js";

/**
 * 讀取資料夾裡所有 NN-<id>.yaml，依檔名排序。
 * 任何一題有問題就丟出 ExerciseError，列出所有檔案的所有問題（每條前面標檔名）。
 */
export async function loadExercises(dir: string): Promise<Exercise[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith(".yaml")).sort();
  if (files.length === 0) throw new ExerciseError(["找不到任何題目（*.yaml）"]);

  const exercises: Exercise[] = [];
  const problems: string[] = [];
  const fileOfId = new Map<string, string>();

  for (const file of files) {
    const exercise = await loadOne(join(dir, file), file, problems);
    if (!exercise) continue;

    if (!new RegExp(`^\\d+-${exercise.id}\\.yaml$`).test(file)) {
      problems.push(`${file}：檔名應該是 NN-${exercise.id}.yaml`);
    }
    const earlier = fileOfId.get(exercise.id);
    if (earlier) {
      problems.push(`${file}：題目 id 和 ${earlier} 重複：${exercise.id}`);
    } else {
      fileOfId.set(exercise.id, file);
    }
    exercises.push(exercise);
  }

  if (problems.length > 0) throw new ExerciseError(problems);
  return exercises;
}

async function loadOne(path: string, file: string, problems: string[]): Promise<Exercise | null> {
  let data: unknown;
  try {
    data = parse(await readFile(path, "utf8"));
  } catch (error) {
    problems.push(`${file}：YAML 解析失敗：${(error as Error).message}`);
    return null;
  }
  try {
    return parseExercise(data);
  } catch (error) {
    if (!(error instanceof ExerciseError)) throw error;
    problems.push(...error.problems.map((p) => `${file}：${p}`));
    return null;
  }
}
