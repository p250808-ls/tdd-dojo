import { type ExerciseSummary, api } from "../api.js";
import { exerciseStatus, type Progress } from "../../engine/progress.js";
import { useAsync, formatTime } from "../useAsync.js";
import { hrefFor } from "../useRoute.js";

const LEVELS = ["", "入門", "進階", "挑戰"];

/** 題目列表的分區（順序就是建議的學習順序） */
const UNITS = [
  {
    id: "start",
    title: "先看全貌",
    description: "第一題先跟著流程圖，把一個功能從需求探索完整走到視覺美化，看懂整套做法。之後的單元再一段一段深入練習。",
  },
  {
    id: "tdd",
    title: "TDD 基礎",
    description: "深入流程中間最核心的一段：把講清楚的需求拆成測試案例、照「紅 → 綠 → 重構」一步一步指揮 AI，再驗收它的成果。",
  },
  {
    id: "ux",
    title: "從畫面到測試",
    description: "往前學測試從哪裡來：寫程式之前先想清楚使用者的流程和畫面的各種狀態，再把它們變成測試案例；也練判斷哪裡該用 TDD。UX 先定、樣式最後調。",
  },
] as const;

export function ExerciseList({ progress, name, guest }: { progress: Progress; name: string; guest: boolean }) {
  const state = useAsync(api.exercises, []);
  if (state.status === "loading") return <p className="muted">載入中…</p>;
  if (state.status === "error") return <p className="error">{state.error.message}</p>;

  return (
    <div className="list-page">
      <section className="intro">
        <h1>{name}，今天練哪一題？</h1>
        <p>
          每一題都是一段真實的需求。你要想清楚使用者要完成什麼、把它寫成測試案例、一步一步下指令給 AI，
          再檢查 AI 交回來的成果。不用寫程式，練的是思考。作答時上方的流程圖會告訴你，這一步在整個開發流程的哪裡。
        </p>
        {guest && (
          <p className="guest-note">
            你正在以<strong>訪客</strong>身分試用：所有題目都能作答，作答會保留在這個瀏覽器（換瀏覽器或按「結束試用」就看不到了）。為了保護同學的隱私，訪客看不到其他人的答案。
          </p>
        )}
        <Guide open={!progress.attempts.some((a) => a.status === "submitted")} />
      </section>
      {UNITS.map((unit) => {
        const list = state.data.filter((e) => (e.unit ?? "tdd") === unit.id);
        if (list.length === 0) return null;
        return (
          <section key={unit.id} className="unit" data-unit={unit.id}>
            <div className="unit-head">
              <h2>{unit.title}</h2>
              <p className="muted">{unit.description}</p>
            </div>
            <ul className="cards">
              {list.map((e) => (
                <ExerciseCard key={e.id} exercise={e} progress={progress} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function ExerciseCard({ exercise, progress }: { exercise: ExerciseSummary; progress: Progress }) {
  const status = exerciseStatus(progress, exercise);
  const href =
    status.state === "submitted" ? hrefFor({ page: "review", id: exercise.id }) : hrefFor({ page: "exercise", id: exercise.id });
  return (
    <li className="card">
      <a href={href} className="card-link" data-exercise={exercise.id}>
        <div className="card-meta">
          <span className={`level level-${exercise.level}`}>{LEVELS[exercise.level]}</span>
          <span className="muted">約 {exercise.minutes} 分鐘 · {exercise.stepIds.length} 步</span>
          {exercise.cli && <span className="cli-badge">進階：需要 Claude Code</span>}
        </div>
        <h2>{exercise.title}</h2>
        <p>{exercise.summary}</p>
        <div className="skills">
          {exercise.skills.map((s) => (
            <span key={s} className="skill">
              {s}
            </span>
          ))}
        </div>
        <div className="card-status">
          {status.state === "not_started" && <span className="muted">尚未開始</span>}
          {status.state === "in_progress" && (
            <span className="status-progress">
              作答中：第 {status.stepIndex + 1}／{exercise.stepIds.length} 步
            </span>
          )}
          {status.state === "outdated" && <span className="status-outdated">題目已更新，請重新開始</span>}
          {status.state === "submitted" && (
            <span className="status-done">
              已交卷 · {status.score === null ? "自評題" : `${status.score} 分`} · {formatTime(status.submittedAt)}
            </span>
          )}
        </div>
      </a>
    </li>
  );
}

/** 還沒交過任何一題的人：提示先看使用說明 */
function Guide({ open }: { open: boolean }) {
  if (!open) return null;
  return (
    <a className="guide-callout" href={hrefFor({ page: "help" })}>
      <strong>第一次使用？</strong> 先看「使用說明與常見問題」：怎麼作答、交出後能不能改、怎麼看別人的答案 →
    </a>
  );
}
