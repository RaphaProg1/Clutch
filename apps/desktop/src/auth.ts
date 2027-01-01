import { createClient } from "@supabase/supabase-js";
import { invoke } from "@tauri-apps/api/core";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import {
  callbackCode,
  pendingValid,
  PUBLIC_URL,
  PUBLIC_KEY,
  SUPABASE_CONFIGURED,
  CALLBACK,
} from "./auth-policy";
export const secure = {
  getItem: (key: string) => invoke<string | null>("auth_read", { key }),
  setItem: (key: string, value: string) =>
    invoke<void>("auth_write", { key, value }),
  removeItem: (key: string) => invoke<void>("auth_write", { key, value: null }),
};
export const supabase = createClient(
  PUBLIC_URL,
  PUBLIC_KEY,
  {
    auth: {
      storage: secure,
      storageKey: "clutch-auth",
      flowType: "pkce",
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal: init?.signal ? AbortSignal.any([init.signal,AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
        }),
    },
  },
);
let callbackBusy = false;
export async function prepareCallback() {
  await invoke("register_auth_protocol");
  await secure.setItem("clutch-auth-pending", String(Date.now()));
}
export async function handleCallback(raw: string) {
  try {
    const returned = new URL(raw);
    if (returned.protocol === "clutch:" && returned.hostname === "auth" && returned.pathname === "/callback" && returned.searchParams.get("error") === "access_denied")
      throw Error("auth_denied");
  } catch (error) {
    if (error instanceof Error && error.message === "auth_denied") throw error;
  }
  const code = callbackCode(raw);
  if (callbackBusy) throw Error("auth_busy");
  callbackBusy = true;
  try {
    const at = Number(await secure.getItem("clutch-auth-pending"));
    if (!pendingValid(at)) throw Error("auth_expired");
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw Error(error.name === "AuthPKCECodeVerifierMissingError" ? "auth_verifier" : "auth_exchange");
    await secure.removeItem("clutch-auth-pending");
  } finally {
    callbackBusy = false;
  }
}
export async function listenAuth(report: (message: string) => void) {
  const seen = new Set<string>();
  const process = (urls: string[]) => {
    for (const raw of urls) {
      if (seen.has(raw)) continue;
      seen.add(raw);
      window.setTimeout(() => seen.delete(raw), 15 * 60 * 1000);
      void handleCallback(raw)
        .then(() => report("auth_ok"))
        .catch((error) => report(
          error instanceof Error && ["auth_busy", "auth_expired", "auth_verifier", "auth_exchange", "auth_denied"].includes(error.message)
            ? error.message : "auth_callback",
        ));
    }
  };
  const off = await onOpenUrl(process);
  try {
    const current = await getCurrent();
    if (current) process(current);
    return off;
  } catch (error) {
    off();
    throw error;
  }
}
export async function oauth(provider: "google" | "discord") {
  if (!SUPABASE_CONFIGURED) throw Error("auth_config");
  try { await invoke("register_auth_protocol"); } catch { throw Error("auth_protocol"); }
  try { await secure.setItem("clutch-auth-pending", String(Date.now())); } catch (cause) {
    const code = cause instanceof Error ? cause.message : String(cause);
    console.error("[CLUTCH] Pending auth storage failure:", code.replace(/[^a-zA-Z0-9_ :.-]/g, "?").slice(0, 180));
    throw Error(/^auth_storage_(dir|create|write|replace|dpapi):\d+$/.test(code) ? code : "auth_storage");
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: CALLBACK, skipBrowserRedirect: true },
  });
  if (error || !data.url) throw Error("auth_network");
  try {
    await invoke("open_auth", { url: data.url });
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : String(cause);
    throw Error(code === "auth_callback" ? "auth_oauth_url" : code === "auth_protocol" ? "auth_protocol" : "auth_browser");
  }
}
