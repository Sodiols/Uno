import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "@/server/db";

/**
 * A real PostgreSQL (PGlite, in-process) with the minimum of Supabase's surroundings stubbed:
 * roles, auth.users/auth.uid(), and realtime.messages/topic()/send(). The project's migrations
 * then run unchanged, so RLS, grants and the transactional functions are tested for real.
 */
const STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
create schema realtime;
create table realtime.messages (id bigserial primary key, topic text not null, extension text not null, event text, payload jsonb, private boolean);
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void
language sql security definer as $$ insert into realtime.messages (topic, extension, event, payload, private) values (topic, 'broadcast', event, payload, private) $$;
grant usage on schema public, auth, realtime to anon, authenticated, service_role;
grant execute on function auth.uid(), realtime.topic() to anon, authenticated, service_role;
grant select, insert on realtime.messages to authenticated;
grant usage, select on sequence realtime.messages_id_seq to authenticated;
`;

export async function createTestDb() {
  const pg = new PGlite();
  await pg.exec(STUBS);
  const dir = join(process.cwd(), "supabase/migrations");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) await pg.exec(readFileSync(join(dir, f), "utf8"));

  /** Runs SQL as a signed-in user (RLS applies) and resets the role afterwards. */
  async function asUser<T>(userId: string | null, sql: string, params: unknown[] = [], topic?: string) {
    return pg.transaction(async (tx) => {
      await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`);
      if (userId) await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role: "authenticated" })]);
      if (topic) await tx.query(`select set_config('realtime.topic', $1, true)`, [topic]);
      return (await tx.query<T>(sql, params)).rows;
    });
  }

  /** The server's Db adapter, backed by PGlite as the service role. */
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      const keys = Object.keys(args);
      const call = `public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")})`;
      const isSet = fn === "get_leaderboard" || fn === "due_games";
      const sql = fn === "get_leaderboard" ? `select to_jsonb(r) as v from ${call} r` : fn === "due_games" ? `select r::text as v from ${call} r` : `select ${call} as v`;
      const rows = await pg.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        return (await tx.query<{ v: unknown }>(sql, keys.map((k) => args[k] ?? null))).rows;
      });
      return (isSet ? rows.map((r) => r.v) : (rows[0]?.v ?? null)) as T;
    },
  };

  async function createUser(opts: { anonymous?: boolean; email?: string } = {}) {
    const id = crypto.randomUUID();
    await pg.query(`insert into auth.users (id, email, is_anonymous) values ($1, $2, $3)`, [id, opts.email ?? null, opts.anonymous ?? true]);
    return id;
  }

  return { pg, db, asUser, createUser };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;
