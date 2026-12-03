import type { PublicStep, StepFeedback } from "../api.js";
import { Markdown } from "../Markdown.js";

interface Props {
  step: PublicStep;
  feedback: StepFeedback;
  selfCheck: number[];
  onSelfCheck: (checked: number[]) => void;
}

/** 交出後的回饋：分數、逐項說明、參考答案、自評清單 */
export function StepFeedbackView({ step, feedback, selfCheck, onSelfCheck }: Props) {
  return (
    <section className="feedback" aria-label="回饋">
      {feedback.score !== null && <ScoreBadge score={feedback.score} />}
      {"results" in feedback && step.type === "order" && <OrderResults step={step} feedback={feedback} />}
      {"options" in feedback && (step.type === "choice" || step.type === "review") && (
        <OptionResults step={step} feedback={feedback} />
      )}
      {"reference" in feedback && (
        <div className="reference">
          <h3>參考答案</h3>
          <Markdown>{feedback.reference}</Markdown>
        </div>
      )}
      {"checklist" in feedback && (
        <Checklist items={feedback.checklist} checked={selfCheck} onChange={onSelfCheck} />
      )}
    </section>
  );
}

export function ScoreBadge({ score }: { score: number }) {
  const percent = Math.round(score * 100);
  const tone = percent === 100 ? "good" : percent >= 50 ? "mid" : "low";
  return <div className={`score score-${tone}`}>本步得分 {percent} 分</div>;
}

function OrderResults({
  step,
  feedback,
}: {
  step: Extract<PublicStep, { type: "order" }>;
  feedback: Extract<StepFeedback, { results: unknown }>;
}) {
  const textOf = new Map(step.items.map((i) => [i.id, i.text]));
  return (
    <ul className="results">
      {feedback.results.map((r) => (
        <li key={`${r.before}-${r.after}`} className={r.ok ? "ok" : "ng"}>
          <div className="result-head">
            <span className="mark">{r.ok ? "✓" : "✗"}</span>
            <span className="result-text">
              「{textOf.get(r.before)}」要排在「{textOf.get(r.after)}」前面
            </span>
          </div>
          <div className="why">
            <Markdown>{r.why}</Markdown>
          </div>
        </li>
      ))}
    </ul>
  );
}

function OptionResults({
  step,
  feedback,
}: {
  step: Extract<PublicStep, { type: "choice" | "review" }>;
  feedback: Extract<StepFeedback, { options: unknown }>;
}) {
  const textOf = new Map(step.options.map((o) => [o.id, o.text]));
  return (
    <ul className="results">
      {feedback.options.map((o) => {
        const right = o.correct === o.selected;
        const label = o.correct ? (o.selected ? "選對了" : "漏選") : o.selected ? "不該選" : "沒選，正確";
        return (
          <li key={o.id} className={right ? "ok" : "ng"}>
            <div className="result-head">
              <span className="mark">{right ? "✓" : "✗"}</span>
              <span className="tag">{label}</span>
              <span className="result-text">{textOf.get(o.id)}</span>
            </div>
            {o.why && (
              <div className="why">
                <Markdown>{o.why}</Markdown>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Checklist({
  items,
  checked,
  onChange,
}: {
  items: string[];
  checked: number[];
  onChange: (checked: number[]) => void;
}) {
  const toggle = (i: number) => onChange(checked.includes(i) ? checked.filter((c) => c !== i) : [...checked, i]);
  return (
    <div className="checklist">
      <h3>
        自我檢查 <span className="muted">（{checked.length}／{items.length}）</span>
      </h3>
      {items.map((item, i) => (
        <label key={item} className="check-item">
          <input type="checkbox" checked={checked.includes(i)} onChange={() => toggle(i)} />
          <span>{item}</span>
        </label>
      ))}
    </div>
  );
}
