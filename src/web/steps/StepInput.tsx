import { DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import type { PublicStep } from "../api.js";
import { Markdown } from "../Markdown.js";
import type { ChoiceAnswer, CliAnswer, OrderAnswer, TextAnswer } from "./answers.js";

interface Props<S, A> {
  step: S;
  answer: A;
  locked: boolean;
  onChange: (answer: A) => void;
}

type StepOf<T extends PublicStep["type"]> = Extract<PublicStep, { type: T }>;

/** 依步驟種類顯示作答區；locked＝已交出，只能看 */
export function StepInput({ step, answer, locked, onChange }: Props<PublicStep, unknown>) {
  switch (step.type) {
    case "text":
      return <TextInput step={step} answer={answer as TextAnswer} locked={locked} onChange={onChange} />;
    case "order":
      return <OrderInput step={step} answer={answer as OrderAnswer} locked={locked} onChange={onChange} />;
    case "choice":
      return <ChoiceInput step={step} answer={answer as ChoiceAnswer} locked={locked} onChange={onChange} />;
    case "review":
      return (
        <>
          <div className="ai-output">
            <div className="ai-output-label">AI 的回覆</div>
            <Markdown>{step.ai_output}</Markdown>
          </div>
          <ChoiceInput step={step} answer={answer as ChoiceAnswer} locked={locked} onChange={onChange} />
        </>
      );
    case "cli":
      return <CliInput step={step} answer={answer as CliAnswer} locked={locked} onChange={onChange} />;
  }
}

function TextInput({ step, answer, locked, onChange }: Props<StepOf<"text">, TextAnswer>) {
  return (
    <textarea
      className="answer-text"
      aria-label="你的答案"
      rows={10}
      placeholder={step.placeholder}
      value={answer.text}
      readOnly={locked}
      onChange={(e) => onChange({ text: e.target.value })}
    />
  );
}

function OrderInput({ step, answer, locked, onChange }: Props<StepOf<"order">, OrderAnswer>) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const textOf = new Map(step.items.map((i) => [i.id, i.text]));
  const move = (from: number, to: number) => onChange({ order: arrayMove(answer.order, from, to) });

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    move(answer.order.indexOf(String(active.id)), answer.order.indexOf(String(over.id)));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={answer.order} strategy={verticalListSortingStrategy}>
        <ol className="order-list">
          {answer.order.map((id, index) => (
            <SortableItem
              key={id}
              id={id}
              index={index}
              text={textOf.get(id) ?? id}
              locked={locked}
              isFirst={index === 0}
              isLast={index === answer.order.length - 1}
              onMove={(delta) => move(index, index + delta)}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableItem(props: {
  id: string;
  index: number;
  text: string;
  locked: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMove: (delta: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.id,
    disabled: props.locked,
  });
  return (
    <li
      ref={setNodeRef}
      className={`order-item${isDragging ? " dragging" : ""}${props.locked ? " locked" : ""}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-id={props.id}
    >
      <span className="order-handle" {...attributes} {...listeners} aria-label="拖拉排序">
        {props.index + 1}
      </span>
      <span className="order-text">{props.text}</span>
      {!props.locked && (
        <span className="order-buttons">
          <button type="button" disabled={props.isFirst} onClick={() => props.onMove(-1)} aria-label="往上移">
            ↑
          </button>
          <button type="button" disabled={props.isLast} onClick={() => props.onMove(1)} aria-label="往下移">
            ↓
          </button>
        </span>
      )}
    </li>
  );
}

function ChoiceInput({
  step,
  answer,
  locked,
  onChange,
}: Props<StepOf<"choice"> | StepOf<"review">, ChoiceAnswer>) {
  const multiple = step.type === "review" || step.multiple;
  const toggle = (id: string) => {
    if (!multiple) return onChange({ selected: [id] });
    const selected = answer.selected.includes(id)
      ? answer.selected.filter((s) => s !== id)
      : [...answer.selected, id];
    onChange({ selected });
  };
  return (
    <fieldset className="choices" disabled={locked}>
      <legend>{multiple ? "可以選多個" : "選一個"}</legend>
      {step.options.map((o) => (
        <label key={o.id} className={`choice${answer.selected.includes(o.id) ? " selected" : ""}`}>
          <input
            type={multiple ? "checkbox" : "radio"}
            name={step.id}
            value={o.id}
            checked={answer.selected.includes(o.id)}
            onChange={() => toggle(o.id)}
          />
          <span className="choice-text">{o.text}</span>
        </label>
      ))}
    </fieldset>
  );
}

function CliInput({ step, answer, locked, onChange }: Props<StepOf<"cli">, CliAnswer>) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(step.starter_prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <>
      <div className="starter">
        <div className="starter-head">
          <span>貼給 Claude Code 的指令</span>
          <button type="button" onClick={copy}>
            {copied ? "已複製" : "複製"}
          </button>
        </div>
        <pre>{step.starter_prompt}</pre>
      </div>
      <label className="paste-label" htmlFor={`paste-${step.id}`}>
        {step.paste_label}
      </label>
      <textarea
        id={`paste-${step.id}`}
        className="answer-text mono"
        rows={12}
        value={answer.pasted}
        readOnly={locked}
        onChange={(e) => onChange({ pasted: e.target.value })}
      />
    </>
  );
}
