// 開發流程的 7 個階段（vibe coding 的整套順序）。題目的步驟可以標在某個階段，
// 作答時畫面上方的流程圖會標出「你現在在這一步」。

export type TddFit = "none" | "bridge" | "best" | "partial" | "rarely";

export interface Stage {
  id: string;
  title: string;
  /** 這個階段在決定什麼 */
  what: string;
  /** 適不適合用 TDD */
  tdd: TddFit;
  /** 屬於 UX 階段（產出「使用者要完成什麼」） */
  ux: boolean;
}

export const STAGES = [
  { id: "discovery", title: "需求探索", what: "誰用、要解決什麼問題、範圍到哪裡", tdd: "none", ux: true },
  { id: "flow", title: "使用者流程", what: "從進來到完成任務的每一步、有哪些頁面", tdd: "none", ux: true },
  { id: "wireframe", title: "線框圖", what: "每一頁哪裡有什麼東西，先不管好不好看", tdd: "none", ux: true },
  { id: "acceptance", title: "驗收條件", what: "把流程翻成「假設…當…就應該…」", tdd: "bridge", ux: false },
  { id: "logic", title: "資料結構＋API＋商業邏輯", what: "要存什麼、API 給什麼、規則怎麼算", tdd: "best", ux: false },
  { id: "ui", title: "前端畫面", what: "用現成元件做出畫面，接上 API，流程走得通", tdd: "partial", ux: false },
  { id: "polish", title: "視覺美化", what: "顏色、字體、間距、動畫", tdd: "rarely", ux: false },
] as const satisfies readonly Stage[];

export type StageId = (typeof STAGES)[number]["id"];
export const STAGE_IDS = STAGES.map((s) => s.id) as [StageId, ...StageId[]];

export const TDD_FIT_LABELS: Record<TddFit, string> = {
  none: "",
  bridge: "轉換點：流程變測試案例",
  best: "TDD 最適合",
  partial: "TDD 部分適用",
  rarely: "幾乎不用 TDD",
};

export type StageState = "done" | "current" | "todo";

/** 流程圖上每個階段的狀態：目前的階段之前是做過的，之後是還沒到的 */
export function stageMap(current: StageId | undefined): ((typeof STAGES)[number] & { state: StageState })[] {
  const index = current === undefined ? -1 : STAGES.findIndex((s) => s.id === current);
  return STAGES.map((s, i) => ({
    ...s,
    state: index === -1 ? "todo" : i < index ? "done" : i === index ? "current" : "todo",
  }));
}
