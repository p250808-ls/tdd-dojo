import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** 題目內容（需求、參考答案、AI 回覆）的 Markdown；不允許原始 HTML */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  );
}
