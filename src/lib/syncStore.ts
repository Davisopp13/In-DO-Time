import { protectTracking } from "./tracking";
import type { Board } from "./tracker";
import { checkedBoard } from "./syncBoard";
import { createClient } from "@supabase/supabase-js";
export class SyncError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const conflict = () =>
  new SyncError(
    409,
    "The cloud board changed. Your edits were not saved. Copy them before reloading the latest board.",
  );
const denied = () =>
  new SyncError(
    403,
    "Access denied. Check the verified owner assignment in migration 008.",
  );
const retry = () =>
  new SyncError(
    503,
    "The cloud service is unavailable. Reload before retrying a save.",
  );
const auth = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
};
const temporary = (error: { status?: number } | null) =>
  error && (!error.status || error.status === 429 || error.status >= 500);
const safeFetch: typeof fetch = (url, options) =>
  fetch(url, {
    ...options,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
export function service(url: string, key: string) {
  const client = createClient(url, key, { auth, global: { fetch: safeFetch } });
  return {
    async login(email: string, password: string) {
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.session)
        throw new SyncError(
          401,
          "Sign-in failed. Use your existing confirmed In DO Time email and password.",
        );
      return {
        token: data.session.access_token,
        refresh: data.session.refresh_token,
        expires: data.session.expires_at!,
      };
    },
    async renew(refresh: string) {
      const { data, error } = await client.auth.refreshSession({
        refresh_token: refresh,
      });
      if (error || !data.session)
        throw new SyncError(
          temporary(error) ? 503 : 401,
          temporary(error)
            ? "Connection interrupted. Try again."
            : "Session expired. Sign in again.",
        );
      return {
        token: data.session.access_token,
        refresh: data.session.refresh_token,
        expires: data.session.expires_at!,
      };
    },
    async logout(token: string) {
      const r = await safeFetch(url + "/auth/v1/logout?scope=local", {
        method: "POST",
        headers: { apikey: key, authorization: "Bearer " + token },
      });
      if (!r.ok) throw retry();
    },
    async authorize(token: string) {
      const {
        data: { user },
        error,
      } = await client.auth.getUser(token);
      if (temporary(error)) throw retry();
      if (error || !user) throw new SyncError(401, "Sign in to continue.");
      if (!user.email_confirmed_at || user.is_anonymous) throw denied();
      const db = createClient(url, key, {
        auth,
        accessToken: async () => token,
        global: { fetch: safeFetch },
      });
      const allow = await db.rpc("idt_tracker_allowed");
      if (
        allow.error &&
        (allow.status === 0 || allow.status === 429 || allow.status >= 500)
      )
        throw retry();
      if (allow.error || allow.data !== true) throw denied();
      const owner = user.id;
      return {
        db,
        owner,
        async read() {
          const { data, error } = await db
            .from("private_tracker")
            .select("revision,board")
            .eq("owner_id", owner)
            .maybeSingle();
          if (error) throw retry();
          if (!data) return null;
          const b = checkedBoard(data.board);
          if (!b || b.revision !== data.revision)
            throw new SyncError(
              422,
              "An existing cloud board uses an unrecognized format. It was left untouched.",
            );
          return b;
        },
        async insert(b: Board) {
          if (!checkedBoard(b) || b.revision !== 0)
            throw new SyncError(400, "Invalid first board.");
          const { error, data } = await db
            .from("private_tracker")
            .insert({ owner_id: owner, revision: 0, board: b })
            .select("revision")
            .single();
          if (error?.code === "23505") throw conflict();
          if (error || data?.revision !== 0) throw retry();
          return b;
        },
        async save(input: unknown, snapshot?: Board, eventWrite = false) {
          const b = checkedBoard(input);
          if (!b)
            throw new SyncError(
              400,
              "Check for restricted data, private URLs or unsupported fields. Use personal details or verified client metadata only.",
            );
          const revision = b.revision;
          const before = snapshot ?? (await this.read());
          if (!before || before.revision !== revision) throw conflict();
          if (
            before.projects.some((p) => !b.projects.some((q) => p.id === q.id))
          )
            throw new SyncError(400, "Existing projects must be retained.");
          if (!eventWrite && !protectTracking(before, b))
            throw new SyncError(
              400,
              "Client cards accept verified project metadata only.",
            );
          b.revision++;
          const { data, error } = await db
            .from("private_tracker")
            .update({ revision: b.revision, board: b })
            .eq("owner_id", owner)
            .eq("revision", revision)
            .select("revision");
          if (error) throw retry();
          if (data?.length !== 1 || data[0].revision !== b.revision)
            throw conflict();
          return b;
        },
      };
    },
  };
}
