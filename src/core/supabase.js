const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "")
  .trim()
  .replace(/\/rest\/v1\/?$/i, "")
  .replace(/\/+$/, "");
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let clientInstance = null;
let clientPromise = null;

export function getSupabaseClient() {
  return clientInstance;
}

export async function ensureSupabaseClient() {
  if (!isSupabaseConfigured) return null;
  if (clientInstance) return clientInstance;
  if (!clientPromise) {
    clientPromise = import("@supabase/supabase-js").then(({ createClient }) => {
      clientInstance = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          flowType: "pkce",
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
      return clientInstance;
    }).catch(() => {
      clientPromise = null;
      return null;
    });
  }
  return clientPromise;
}

let currentSession = null;
const authListeners = new Set();

export function getCurrentSession() {
  return currentSession;
}

export function getCurrentUser() {
  return currentSession?.user || null;
}

export function subscribeAuth(listener) {
  authListeners.add(listener);
  return () => authListeners.delete(listener);
}

function notifyAuth(event, session) {
  currentSession = session || null;
  authListeners.forEach(fn => {
    try { fn(event, currentSession); } catch (e) {}
  });
}

let authInitialized = false;

export async function initSupabaseAuth() {
  if (!isSupabaseConfigured || authInitialized) return currentSession;
  authInitialized = true;

  const supabase = await ensureSupabaseClient();
  if (!supabase) return null;

  supabase.auth.onAuthStateChange((event, session) => {
    notifyAuth(event, session);
  });

  try {
    const { data } = await supabase.auth.getSession();
    currentSession = data?.session || null;
    notifyAuth("INITIAL_SESSION", currentSession);
  } catch (e) {
    currentSession = null;
  }
  return currentSession;
}

export async function signInWithGoogle() {
  const supabase = await ensureSupabaseClient();
  if (!supabase) return { error: { message: "Chưa cấu hình Supabase trên bản chạy cục bộ này." } };
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  return supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo }
  });
}

export async function signInWithEmail(email, password) {
  const supabase = await ensureSupabaseClient();
  if (!supabase) return { error: { message: "Chưa cấu hình Supabase." } };
  return supabase.auth.signInWithPassword({ email: email.trim(), password });
}

export async function signUpWithEmail(email, password, displayName = "") {
  const supabase = await ensureSupabaseClient();
  if (!supabase) return { error: { message: "Chưa cấu hình Supabase." } };
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  return supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: redirectTo,
      data: { full_name: displayName.trim() }
    }
  });
}

export async function signOutAccount() {
  const supabase = await ensureSupabaseClient();
  if (!supabase) return { error: null };
  return supabase.auth.signOut();
}
