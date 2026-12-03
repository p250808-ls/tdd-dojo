import { type ColumnType, type Generated, Kysely, PostgresDialect } from "kysely";
import pg from "pg";

// 欄位定義對應 db/migrations；改 migration 時這裡一起改

type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;

interface AllowedEmails {
  email: string;
  added_by: string;
  created_at: Generated<Date>;
}

interface Users {
  id: Generated<string>;
  firebase_uid: string;
  email: string;
  display_name: string;
  created_at: Generated<Date>;
  last_login_at: Timestamp;
}

interface Attempts {
  id: Generated<string>;
  user_id: string;
  exercise_id: string;
  exercise_version: number;
  seed: number;
  status: Generated<"in_progress" | "submitted" | "abandoned">;
  score: ColumnType<string | null, number | null | undefined, number | null>;
  started_at: Timestamp;
  submitted_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
}

interface StepAnswers {
  attempt_id: string;
  step_id: string;
  answer: ColumnType<unknown, string, string>;
  submitted: Generated<boolean>;
  score: ColumnType<string | null, number | null | undefined, number | null>;
  feedback: ColumnType<unknown, string | null | undefined, string | null>;
  self_check: ColumnType<number[], string | undefined, string>;
  updated_at: Timestamp;
}

export interface Database {
  allowed_emails: AllowedEmails;
  users: Users;
  attempts: Attempts;
  step_answers: StepAnswers;
}

export type Db = Kysely<Database>;

// bigint（int8）回傳字串，numeric 回傳字串：在 store 裡轉成需要的型別
export function createDb(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString, max: 5, options: "-c timezone=Asia/Taipei" });
  // 閒置的連線被資料庫切斷（例如資料庫重新啟動）時只記下來，不讓整個服務當掉；下次查詢會重新連線
  pool.on("error", (error) => console.error("資料庫連線中斷：", error.message));
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}
