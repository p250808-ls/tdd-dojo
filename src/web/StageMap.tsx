import { type StageId, STAGES, TDD_FIT_LABELS, stageMap } from "../engine/stages.js";

/**
 * 開發流程圖：需求探索 → 使用者流程 → 線框圖 →（轉換點）驗收條件 → 資料與邏輯 → 前端畫面 → 視覺美化。
 * current：這一步在哪個階段（亮起來）；covered：這題會練到的階段（開始頁用）。
 */
export function StageMap({ current, covered }: { current?: StageId; covered?: StageId[] }) {
  const stages = stageMap(current);
  const now = STAGES.find((s) => s.id === current);
  return (
    <figure className="stage-map" aria-label="開發流程圖">
      <ol>
        {stages.map((s, i) => {
          const classes = [`stage`, `stage-${s.state}`, s.ux ? "stage-ux" : "", covered?.includes(s.id) ? "stage-covered" : ""];
          return (
            <li key={s.id} className={classes.filter(Boolean).join(" ")} data-stage={s.id} aria-current={s.state === "current" ? "step" : undefined}>
              <span className="stage-dot">{s.state === "done" ? "✓" : i + 1}</span>
              <span className="stage-title">{s.title}</span>
              {s.state === "current" && <span className="stage-here">你在這裡</span>}
              {TDD_FIT_LABELS[s.tdd] && <span className={`stage-tdd tdd-${s.tdd}`}>{TDD_FIT_LABELS[s.tdd]}</span>}
            </li>
          );
        })}
      </ol>
      <figcaption>
        <span className="stage-legend-ux">UX 階段：產出「使用者要完成什麼」</span>
        {now ? (
          <span>
            這一步在做：<strong>{now.title}</strong>，{now.what}
          </span>
        ) : covered && covered.length > 0 ? (
          <span>框起來的是這題會練到的階段</span>
        ) : null}
      </figcaption>
    </figure>
  );
}
