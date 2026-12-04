import { existsSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Hono } from "hono";

const root = join(import.meta.dirname, "../..");
export const exercisesDir = join(root, "content/exercises");
export const introPath = join(root, "content/tdd-intro.md");
export const uxIntroPath = join(root, "content/ux-intro.md");
export const guidePath = join(root, "content/guide.md");
export const aboutPath = join(root, "content/about.md");

/** 加上打包好的網頁（dist/web）並開始提供服務 */
export function serveWithWeb<E extends object>(app: Hono<E>, label: string): void {
  if (existsSync(join(root, "dist/web"))) {
    const relative = join("dist", "web");
    app.use("/*", serveStatic({ root: relative }));
    // 單頁應用：其他網址都回 index.html
    app.get("*", serveStatic({ path: join(relative, "index.html") }));
  }
  const port = Number(process.env.PORT ?? 8787);
  serve({ fetch: app.fetch, port }, () => console.log(`tdd-dojo 啟動：http://localhost:${port}（${label}）`));
}

/** 讀逗號分隔的 Email 清單，一律小寫 */
export function emailList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** 開關型的變數：true／1／on／yes 是開，其他（包括沒設定）都是關 */
export function switchOn(value: string | undefined): boolean {
  return ["true", "1", "on", "yes"].includes((value ?? "").trim().toLowerCase());
}
