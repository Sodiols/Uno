import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** The server's only path to the database: calls to the SECURITY DEFINER functions in the migration. */
export interface Db {
  rpc<T>(fn: string, args: Record<string, unknown>): Promise<T>;
}

export class DbError extends Error {}

export function supabaseDb(): Db {
  const admin = createAdminClient();
  return {
    async rpc<T>(fn: string, args: Record<string, unknown>) {
      const { data, error } = await admin.rpc(fn, args);
      if (error) throw new DbError(`${fn} failed: ${error.message}`);
      return data as T;
    },
  };
}
