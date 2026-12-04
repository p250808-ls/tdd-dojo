import { type Selectable, type Transaction, sql } from "kysely";
import { z } from "zod";
import { type Attempt, type ExerciseRef, type Progress, ProgressError, type StepRecord } from "../engine/progress.js";
import type { StepFeedback } from "../engine/submit.js";
import { type AuthUser, GUEST_EMAIL_PATTERN } from "./auth.js";
import type { Database, Db } from "./db.js";

/** 備份檔格式不對，或資料庫不是空的 */
export class BackupError extends Error {}

/** 備份的資料表（依外鍵順序）和排序方式 */
const BACKUP_TABLES = [
  ["allowed_emails", "t.email"],
  ["users", "t.id"],
  ["attempts", "t.id"],
  ["step_answers", "t.attempt_id, t.step_id"],
] as const;

const rowList = z.array(z.record(z.string(), z.unknown()));
const backupSchema = z.object({
  format: z.literal("tdd-dojo-backup"),
  version: z.literal(1),
  tables: z.object({ allowed_emails: rowList, users: rowList, attempts: rowList, step_answers: rowList }),
});

/** 找不到資料，或不是自己的（不讓人知道別人的作答存在） */
export class NotFoundError extends Error {}

export interface AllowedEmail {
  email: string;
  addedBy: string;
  createdAt: string;
}

export interface UserProgress {
  name: string;
  email: string;
  lastLoginAt: string;
  progress: Progress;
}

/** 備份檔：每個資料表的所有資料列（時間是 ISO 字串）*/
export interface Backup {
  format: "tdd-dojo-backup";
  version: 1;
  exportedAt: string;
  tables: {
    allowed_emails: Record<string, unknown>[];
    users: Record<string, unknown>[];
    attempts: Record<string, unknown>[];
    step_answers: Record<string, unknown>[];
  };
}

export interface Peer {
  name: string;
  attempt: Attempt;
}

type AttemptRow = Selectable<Database["attempts"]>;
type StepRow = Selectable<Database["step_answers"]>;
type Executor = Db | Transaction<Database>;

/** 資料庫存取；作答規則用 engine/progress.ts 的純函式檢查，這裡只負責讀寫 */
export function createStore(db: Db) {
  return {
    async isAllowed(email: string): Promise<boolean> {
      const row = await db
        .selectFrom("allowed_emails")
        .select("email")
        .where("email", "=", email.toLowerCase())
        .executeTakeFirst();
      return row !== undefined;
    },

    /** 登入：建立或更新使用者，回傳使用者 id */
    async login(user: AuthUser): Promise<string> {
      const row = await db
        .insertInto("users")
        .values({ firebase_uid: user.uid, email: user.email, display_name: user.name, last_login_at: new Date() })
        .onConflict((oc) =>
          oc.column("email").doUpdateSet({ firebase_uid: user.uid, display_name: user.name, last_login_at: new Date() }),
        )
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    },

    /** 自己的作答紀錄（不含作廢的），依開始時間排列 */
    async progress(userId: string): Promise<Progress> {
      const rows = await db
        .selectFrom("attempts")
        .selectAll()
        .where("user_id", "=", userId)
        .where("status", "!=", "abandoned")
        .orderBy("id")
        .execute();
      return { version: 1, attempts: await withSteps(db, rows) };
    },

    /** 開始作答；同一版已在作答中就拒絕，舊版的作答中紀錄改成作廢 */
    async start(userId: string, exercise: ExerciseRef, seed: number): Promise<Attempt> {
      return db.transaction().execute(async (tx) => {
        const current = await tx
          .selectFrom("attempts")
          .select(["id", "exercise_version"])
          .where("user_id", "=", userId)
          .where("exercise_id", "=", exercise.id)
          .where("status", "=", "in_progress")
          .forUpdate()
          .executeTakeFirst();
        if (current?.exercise_version === exercise.version) throw new ProgressError("這題已經在作答中");
        if (current) await tx.updateTable("attempts").set({ status: "abandoned" }).where("id", "=", current.id).execute();
        const row = await tx
          .insertInto("attempts")
          .values({
            user_id: userId,
            exercise_id: exercise.id,
            exercise_version: exercise.version,
            seed,
            started_at: new Date(),
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        return toAttempt(row, []);
      });
    },

    /** 用作答規則改一筆自己的作答，存回資料庫並回傳改好的作答 */
    async change(userId: string, attemptId: string, change: (p: Progress) => Progress): Promise<Attempt> {
      if (!/^\d{1,18}$/.test(attemptId)) throw new NotFoundError("找不到這次作答");
      return db.transaction().execute(async (tx) => {
        const row = await tx
          .selectFrom("attempts")
          .selectAll()
          .where("id", "=", attemptId)
          .where("user_id", "=", userId)
          .where("status", "!=", "abandoned")
          .forUpdate()
          .executeTakeFirst();
        if (!row) throw new NotFoundError("找不到這次作答");
        const [before] = await withSteps(tx, [row]);
        const after = change({ version: 1, attempts: [before!] }).attempts.find((a) => a.id === attemptId)!;
        await save(tx, before!, after);
        const [saved] = await withSteps(tx, [
          await tx.selectFrom("attempts").selectAll().where("id", "=", attemptId).executeTakeFirstOrThrow(),
        ]);
        return saved!;
      });
    },

    /** 這題至少交卷過一次 */
    async hasSubmitted(userId: string, exerciseId: string): Promise<boolean> {
      const row = await db
        .selectFrom("attempts")
        .select("id")
        .where("user_id", "=", userId)
        .where("exercise_id", "=", exerciseId)
        .where("status", "=", "submitted")
        .executeTakeFirst();
      return row !== undefined;
    },

    /** 其他人在這一版「最新一次交卷」的作答，最近交卷的排前面 */
    async peers(userId: string, exercise: ExerciseRef): Promise<Peer[]> {
      const latest = await db
        .selectFrom("attempts")
        .selectAll()
        .distinctOn("user_id")
        .where("user_id", "!=", userId)
        .where("user_id", "not in", db.selectFrom("users").select("id").where("email", "like", GUEST_EMAIL_PATTERN))
        .where("exercise_id", "=", exercise.id)
        .where("exercise_version", "=", exercise.version)
        .where("status", "=", "submitted")
        .orderBy("user_id")
        .orderBy("submitted_at", "desc")
        .orderBy("id", "desc")
        .execute();
      latest.sort((a, b) => b.submitted_at!.getTime() - a.submitted_at!.getTime() || Number(b.id) - Number(a.id));
      const names = new Map<string, string>();
      if (latest.length > 0) {
        const users = await db
          .selectFrom("users")
          .select(["id", "display_name"])
          .where("id", "in", latest.map((a) => a.user_id))
          .execute();
        for (const u of users) names.set(u.id, u.display_name);
      }
      const attempts = await withSteps(db, latest);
      return latest.map((row, i) => ({ name: names.get(row.user_id) ?? "", attempt: attempts[i]! }));
    },

    /** 管理：白名單，依加入順序 */
    async allowedEmails(): Promise<AllowedEmail[]> {
      const rows = await db.selectFrom("allowed_emails").selectAll().orderBy("created_at").orderBy("email").execute();
      return rows.map((r) => ({ email: r.email, addedBy: r.added_by, createdAt: r.created_at.toISOString() }));
    },

    /** 管理：加進白名單；已經在名單裡回傳 false */
    async allow(email: string, addedBy: string): Promise<boolean> {
      const rows = await db
        .insertInto("allowed_emails")
        .values({ email: email.trim().toLowerCase(), added_by: addedBy })
        .onConflict((oc) => oc.column("email").doNothing())
        .returning("email")
        .execute();
      return rows.length > 0;
    },

    /** 管理：從白名單移除；不在名單裡回傳 false。作答紀錄保留 */
    async disallow(email: string): Promise<boolean> {
      const rows = await db
        .deleteFrom("allowed_emails")
        .where("email", "=", email.trim().toLowerCase())
        .returning("email")
        .execute();
      return rows.length > 0;
    },

    /** 管理：試用過的訪客人數 */
    async guestCount(): Promise<number> {
      const row = await db
        .selectFrom("users")
        .select((eb) => eb.fn.countAll<string>().as("n"))
        .where("email", "like", GUEST_EMAIL_PATTERN)
        .executeTakeFirstOrThrow();
      return Number(row.n);
    },

    /** 管理：登入過的每個人（不含訪客）和他們的作答紀錄，依名稱排列 */
    async everyone(): Promise<UserProgress[]> {
      const users = await db
        .selectFrom("users")
        .selectAll()
        .where("email", "not like", GUEST_EMAIL_PATTERN)
        .orderBy("display_name")
        .orderBy("id")
        .execute();
      const rows = await db.selectFrom("attempts").selectAll().where("status", "!=", "abandoned").orderBy("id").execute();
      const attempts = await withSteps(db, rows);
      return users.map((u) => ({
        name: u.display_name,
        email: u.email,
        lastLoginAt: u.last_login_at.toISOString(),
        progress: { version: 1, attempts: attempts.filter((_, i) => rows[i]!.user_id === u.id) },
      }));
    },

    /** 備份：匯出全部資料表 */
    async exportAll(): Promise<Backup> {
      const tables = {} as Backup["tables"];
      for (const [name, order] of BACKUP_TABLES) {
        const result = await sql<{ rows: Record<string, unknown>[] }>`
          select coalesce(jsonb_agg(to_jsonb(t) order by ${sql.raw(order)}), '[]'::jsonb) as rows
          from ${sql.table(name)} t`.execute(db);
        tables[name] = result.rows[0]!.rows;
      }
      return { format: "tdd-dojo-backup", version: 1, exportedAt: new Date().toISOString(), tables };
    },

    /** 還原：只能還原到空的資料庫 */
    async importAll(data: unknown): Promise<void> {
      const parsed = backupSchema.safeParse(data);
      if (!parsed.success) throw new BackupError("不是 tdd-dojo 的備份檔");
      const backup = parsed.data;
      await db.transaction().execute(async (tx) => {
        for (const [name] of BACKUP_TABLES) {
          const count = await sql<{ n: string }>`select count(*) as n from ${sql.table(name)}`.execute(tx);
          if (Number(count.rows[0]!.n) > 0) throw new BackupError("資料庫不是空的，為了不覆蓋現有資料，拒絕還原");
        }
        // 依外鍵順序寫入；identity 欄位照備份裡的 id
        for (const [name] of BACKUP_TABLES) {
          const rows = JSON.stringify(backup.tables[name]);
          await sql`insert into ${sql.table(name)} overriding system value
            select * from jsonb_populate_recordset(null::${sql.table(name)}, ${rows}::jsonb)`.execute(tx);
        }
        // 讓之後新增的 id 接在還原的資料後面
        for (const name of ["users", "attempts"]) {
          await sql`select setval(pg_get_serial_sequence(${name}, 'id'),
            coalesce((select max(id) from ${sql.table(name)}), 0) + 1, false)`.execute(tx);
        }
      });
    },
  };
}

export type Store = ReturnType<typeof createStore>;

async function withSteps(db: Executor, rows: AttemptRow[]): Promise<Attempt[]> {
  if (rows.length === 0) return [];
  const steps = await db
    .selectFrom("step_answers")
    .selectAll()
    .where("attempt_id", "in", rows.map((r) => r.id))
    .execute();
  return rows.map((row) =>
    toAttempt(
      row,
      steps.filter((s) => s.attempt_id === row.id),
    ),
  );
}

function toAttempt(row: AttemptRow, steps: StepRow[]): Attempt {
  const attempt: Attempt = {
    id: row.id,
    exerciseId: row.exercise_id,
    exerciseVersion: row.exercise_version,
    seed: row.seed,
    status: row.status === "submitted" ? "submitted" : "in_progress",
    startedAt: row.started_at.toISOString(),
    steps: {},
  };
  if (row.status === "submitted") {
    attempt.submittedAt = row.submitted_at!.toISOString();
    attempt.score = row.score === null ? null : Number(row.score);
  }
  for (const s of steps) {
    const record: StepRecord = { answer: s.answer, submitted: s.submitted, selfCheck: s.self_check };
    if (s.feedback !== null) record.feedback = s.feedback as StepFeedback;
    attempt.steps[s.step_id] = record;
  }
  return attempt;
}

/** 只寫入有變的部分 */
async function save(tx: Transaction<Database>, before: Attempt, after: Attempt): Promise<void> {
  if (after.status !== before.status) {
    await tx
      .updateTable("attempts")
      .set({ status: after.status, score: after.score ?? null, submitted_at: after.submittedAt ?? null })
      .where("id", "=", after.id)
      .execute();
  }
  for (const [stepId, record] of Object.entries(after.steps)) {
    if (JSON.stringify(record) === JSON.stringify(before.steps[stepId])) continue;
    const values = {
      answer: JSON.stringify(record.answer ?? null),
      submitted: record.submitted,
      score: record.feedback?.score ?? null,
      feedback: record.feedback ? JSON.stringify(record.feedback) : null,
      self_check: JSON.stringify(record.selfCheck),
      updated_at: new Date(),
    };
    await tx
      .insertInto("step_answers")
      .values({ attempt_id: after.id, step_id: stepId, ...values })
      .onConflict((oc) => oc.columns(["attempt_id", "step_id"]).doUpdateSet(values))
      .execute();
  }
}
