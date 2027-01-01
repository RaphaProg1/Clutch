export const CALLBACK = "clutch://auth/callback";
export const PUBLIC_URL = import.meta.env.VITE_SUPABASE_URL || "https://unconfigured.supabase.co";
export const PUBLIC_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "unconfigured";
export const SUPABASE_CONFIGURED = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
export const EMAIL_PT =
  "Verifique sua caixa de entrada. O e-mail do CLUTCH pode chegar à pasta de spam ou lixo eletrônico. Caso isso aconteça, marque-o como 'Não é spam'.";
export const EMAIL_EN =
  "Check your inbox. Emails from CLUTCH may land in your spam or junk folder. If this happens, mark the email as 'Not spam'.";
export function callbackCode(raw: string): string {
  if (raw.length > 4096) throw Error("auth_callback");
  const u = new URL(raw);
  if (
    u.protocol !== "clutch:" ||
    u.hostname !== "auth" ||
    u.pathname !== "/callback" ||
    u.port ||
    u.username ||
    u.password ||
    u.hash
  )
    throw Error("auth_callback");
  if (
    [...u.searchParams.keys()].some((k) => k !== "code") ||
    u.searchParams.getAll("code").length !== 1
  )
    throw Error("auth_callback");
  const code = u.searchParams.get("code")!;
  if (!/^[a-zA-Z0-9_-]{16,256}$/.test(code)) throw Error("auth_callback");
  return code;
}
export function pendingValid(at: number, now = Date.now()) {
  return Number.isFinite(at) && now >= at && now - at < 15 * 60 * 1000;
}
export function resendSeconds(until: number, now = Date.now()) {
  return Math.max(0, Math.ceil((until - now) / 1000));
}
