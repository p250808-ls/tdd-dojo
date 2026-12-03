// 正式啟動點：API＋提供打包好的網頁（dist/web）
import { existsSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { loadExercises } from "../engine/index.js";
import { createApp } from "./app.js";

const root = join(import.meta.dirname, "../..");
const webDir = join(root, "dist/web");
const exercises = await loadExercises(join(root, "content/exercises"));
const app = createApp({ exercises });

if (existsSync(webDir)) {
  const relative = join("dist", "web");
  app.use("/*", serveStatic({ root: relative }));
  // 單頁應用：其他網址都回 index.html
  app.get("*", serveStatic({ path: join(relative, "index.html") }));
}

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => {
  console.log(`tdd-dojo 啟動：http://localhost:${port}（${exercises.length} 題）`);
});
