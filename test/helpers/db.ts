import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeEach } from "vitest";
import { type Db, createDb } from "../../src/server/db.js";

/**
 * 每個測試檔開一個全新的資料庫，套用 db/migrations 的 up 部分；每個測試前清空資料。
 * 需要 TEST_DATABASE_URL（連到可以建資料庫的 Postgres，例如本機或 CI 的 postgres 服務）。
 */
export function useTestDb(): { db: () => Db } {
  const base = process.env.TEST_DATABASE_URL;
  if (!base) throw new Error("需要設定 TEST_DATABASE_URL 才能跑資料庫測試");
  const name = `tdd_dojo_test_${randomBytes(4).toString("hex")}`;
  const admin = new pg.Client({ connectionString: base });
  const url = new URL(base);
  url.pathname = `/${name}`;
  const testUrl = url.toString();
  let db: Db | undefined;

  const ready = (async () => {
    await admin.connect();
    await admin.query(`create database ${name}`);
    db = createDb(testUrl);
    const client = new pg.Client({ connectionString: testUrl });
    await client.connect();
    for (const file of migrationFiles()) await client.query(upPart(file));
    await client.end();
  })();

  beforeEach(async () => {
    await ready;
    const client = new pg.Client({ connectionString: testUrl });
    await client.connect();
    await client.query("truncate step_answers, attempts, users, allowed_emails restart identity cascade");
    await client.end();
  });

  afterAll(async () => {
    await ready.catch(() => {});
    await db?.destroy();
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.end();
  });

  return {
    db: () => {
      if (!db) throw new Error("資料庫還沒準備好");
      return db;
    },
  };
}

function migrationFiles(): string[] {
  const dir = join(import.meta.dirname, "../../db/migrations");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"));
}

function upPart(sql: string): string {
  const start = sql.indexOf("-- migrate:up");
  const end = sql.indexOf("-- migrate:down");
  if (start === -1 || end === -1) throw new Error("migration 缺少 -- migrate:up 或 -- migrate:down");
  return sql.slice(start, end);
}
