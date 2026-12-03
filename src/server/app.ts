import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { AnswerError, type Exercise, submitStep, toPublicExercise } from "../engine/index.js";

const MAX_BODY_BYTES = 100 * 1024;

const submitBody = z.object({
  version: z.int(),
  answer: z.unknown().refine((v) => v !== undefined),
});

/** API（不含提供網頁檔案的部分，那在 main.ts） */
export function createApp(options: { exercises: Exercise[] }): Hono {
  const byId = new Map(options.exercises.map((e) => [e.id, e]));
  const app = new Hono();

  app.get("/api/health", (c) => c.json({ ok: true }));

  app.get("/api/exercises", (c) =>
    c.json(
      options.exercises.map((e) => ({
        id: e.id,
        version: e.version,
        title: e.title,
        level: e.level,
        minutes: e.minutes,
        cli: e.cli ?? false,
        skills: e.skills,
        summary: e.summary,
        stepIds: e.steps.map((s) => s.id),
      })),
    ),
  );

  app.get("/api/exercises/:id", (c) => {
    const exercise = byId.get(c.req.param("id"));
    if (!exercise) return c.json({ error: "找不到這題" }, 404);
    const seed = Number(c.req.query("seed"));
    if (!Number.isInteger(seed)) return c.json({ error: "seed 必須是整數" }, 400);
    return c.json(toPublicExercise(exercise, seed));
  });

  app.post(
    "/api/exercises/:id/steps/:stepId/submit",
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "答案太長了" }, 413) }),
    async (c) => {
      const exercise = byId.get(c.req.param("id"));
      const step = exercise?.steps.find((s) => s.id === c.req.param("stepId"));
      if (!exercise || !step) return c.json({ error: "找不到這題或這一步" }, 404);

      let json: unknown;
      try {
        json = await c.req.json();
      } catch {
        return c.json({ error: "內容不是 JSON" }, 400);
      }
      const body = submitBody.safeParse(json);
      if (!body.success) return c.json({ error: "需要 version 和 answer" }, 400);
      if (body.data.version !== exercise.version) {
        return c.json({ error: "題目已經更新，請重新開始這題" }, 409);
      }

      try {
        return c.json(submitStep(step, body.data.answer));
      } catch (error) {
        if (error instanceof AnswerError) return c.json({ error: error.message }, 400);
        throw error;
      }
    },
  );

  app.all("/api/*", (c) => c.json({ error: "找不到" }, 404));

  return app;
}
