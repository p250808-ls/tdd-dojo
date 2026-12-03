-- migrate:up

-- 能登入的 Email（ADMIN_EMAILS 裡的人不用列在這裡也能登入）
create table allowed_emails (
  email       text primary key check (email = lower(email)),
  added_by    text not null,
  created_at  timestamptz not null default now()
);

-- 登入過的使用者（只存 Email 和 Google 名稱）
create table users (
  id            bigint generated always as identity primary key,
  firebase_uid  text not null unique,
  email         text not null unique,
  display_name  text not null,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz not null default now()
);

-- 一次作答（同一題可以重練，一個人一題可能有多筆）
create table attempts (
  id                bigint generated always as identity primary key,
  user_id           bigint not null references users(id),
  exercise_id       text not null,
  exercise_version  int  not null,
  seed              int  not null,             -- 排序題打亂順序用
  status            text not null default 'in_progress'
                    check (status in ('in_progress', 'submitted', 'abandoned')),
  score             numeric(5,2),              -- 交卷時計算，0～100
  started_at        timestamptz not null default now(),
  submitted_at      timestamptz
);
create index attempts_exercise_status on attempts (exercise_id, status);
create unique index attempts_one_in_progress on attempts (user_id, exercise_id) where status = 'in_progress';

-- 每一步的答案
create table step_answers (
  attempt_id   bigint not null references attempts(id) on delete cascade,
  step_id      text   not null,
  answer       jsonb  not null,
  submitted    boolean not null default false,
  score        numeric(4,3),                   -- 自動判分的步驟才有，0～1
  feedback     jsonb,                          -- 交出後的判分結果＋參考答案
  self_check   jsonb not null default '[]',    -- 自評勾了哪幾項
  updated_at   timestamptz not null default now(),
  primary key (attempt_id, step_id)
);

-- migrate:down
drop table step_answers;
drop table attempts;
drop table users;
drop table allowed_emails;
