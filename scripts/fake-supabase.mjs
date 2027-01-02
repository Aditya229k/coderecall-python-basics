/* Test double for js/lib/supabase-client.js — used only by dom_tests.mjs
   via test-loader.mjs. Simulates Supabase Auth + tables in memory so UI
   logic can be tested without live keys. Never shipped to the browser. */

const state = {
  user: { id: "test-user-1", email: "student@example.com",
          user_metadata: { full_name: "Test Student" },
          app_metadata: { provider: "email" } },
  session: null,
  progressRow: null,
  calls: [],
  authCallback: null,
};
state.session = process.env.FAKE_GUEST === "1" ? null : { user: state.user };
// Seed a remote progress row (e.g. solved on localhost, opening the live
// site on a fresh origin) and/or simulate the user_progress table erroring
// (missing table / RLS / offline). Tests may flip state.progressError.
if (process.env.FAKE_REMOTE_SOLVED) {
  state.progressRow = {
    solved: { [process.env.FAKE_REMOTE_SOLVED]: true },
    attempts: { [process.env.FAKE_REMOTE_SOLVED]: 1 },
    drafts: {}, hints_used: {},
  };
}
state.progressError = process.env.FAKE_PROGRESS_ERROR === "1";
globalThis.__fakeDb = state;

function tableApi(table) {
  return {
    select() { return this; },
    eq() { return this; },
    async maybeSingle() {
      if (table === "user_progress" && state.progressError) {
        return { data: null, error: { message: "relation \"public.user_progress\" does not exist" } };
      }
      if (table === "user_progress") return { data: state.progressRow, error: null };
      if (table === "profiles") return { data: { id: state.user.id, email: state.user.email, full_name: "Test Student", avatar_url: null }, error: null };
      return { data: null, error: null };
    },
    async upsert(row) {
      state.calls.push({ op: "upsert", table, row });
      if (table === "user_progress" && state.progressError) {
        return { error: { message: "relation \"public.user_progress\" does not exist" } };
      }
      if (table === "user_progress") {
        state.progressRow = { solved: row.solved, attempts: row.attempts,
          drafts: row.drafts, hints_used: row.hints_used };
      }
      return { error: null };
    },
    async insert(row) {
      state.calls.push({ op: "insert", table, row });
      return { error: null };
    },
  };
}

const client = {
  auth: {
    async getSession() { return { data: { session: state.session } }; },
    onAuthStateChange(cb) { state.authCallback = cb; },
    async signUp({ email, options }) {
      state.calls.push({ op: "signUp", email });
      if (email === "taken@example.com") return { data: {}, error: { message: "User already registered" } };
      if (options && options.data && options.data.full_name) {
        state.user = { ...state.user, user_metadata: { full_name: options.data.full_name } };
      }
      if (email === "confirm@example.com") {
        return { data: { user: state.user, session: null }, error: null };
      }
      state.session = { user: state.user };
      if (state.authCallback) state.authCallback("SIGNED_IN", state.session);
      return { data: { user: state.user, session: state.session }, error: null };
    },
    async signInWithPassword({ email, password }) {
      state.calls.push({ op: "signIn", email });
      if (password !== "secret1") return { data: {}, error: { message: "Invalid login credentials" } };
      state.session = { user: state.user };
      if (state.authCallback) state.authCallback("SIGNED_IN", state.session);
      return { data: { user: state.user, session: state.session }, error: null };
    },
    async signOut() {
      state.calls.push({ op: "signOut" });
      state.session = null;
      if (state.authCallback) state.authCallback("SIGNED_OUT", null);
      return { error: null };
    },
    async resetPasswordForEmail(email) {
      state.calls.push({ op: "reset", email });
      return { error: null };
    },
    async updateUser({ password }) {
      state.calls.push({ op: "updatePassword", password });
      return { data: { user: state.user }, error: null };
    },
  },
  from(table) { return tableApi(table); },
};

export async function getSupabase() { return client; }
