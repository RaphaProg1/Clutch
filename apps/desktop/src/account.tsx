import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase, oauth, prepareCallback } from "./auth";
import { CALLBACK, EMAIL_PT, EMAIL_EN, resendSeconds, SUPABASE_CONFIGURED } from "./auth-policy";
import type { Translate } from "./data";
import googleG from "./assets/google-g.png";
import discordSymbol from "./assets/discord-symbol.svg";

const Community = lazy(() => import("./community").then((module) => ({ default: module.Community })));
const CloudBackup = lazy(() => import("./cloud-backup").then((module) => ({ default: module.CloudBackup })));
const Friends = lazy(() => import("./friends").then((module) => ({ default: module.Friends })));
type MailKind = "signup" | "recovery" | "email_change";
function savedMailKind(): MailKind {
  const value = localStorage.getItem("clutch-mail-kind");
  return value === "recovery" || value === "email_change" ? value : "signup";
}
export function Account({ t, welcome = false, onAuthenticated, onGuest }: { t: Translate; welcome?: boolean; onAuthenticated?: () => void; onGuest?: () => void }) {
  const [user, setUser] = useState<User | null>(null),
    [loading, load] = useState(true),
    [busy, wait] = useState(false);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [visibility, setVisibility] = useState("private");
  const [message, msg] = useState(""),
    [error, err] = useState(""),
    [accepted, accept] = useState(false),
    [requested, setRequested] = useState(false),
    [kind, mailKind] = useState<MailKind>(savedMailKind),
    [otp, setOtp] = useState("");
  const [until, deadline] = useState(
      Number(localStorage.getItem("clutch-mail-until") ?? 0),
    ),
    [seconds, left] = useState(0);
  const [deletion, setDeletion] = useState("");
  const lock = useRef(false);
  const label = (pt: string, en: string) => t(pt, en);
  useEffect(() => {
    if (user) onAuthenticated?.();
  }, [user, onAuthenticated]);
  useEffect(() => {
    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error)
          err(
            label(
              "Não foi possível restaurar a sessão.",
              "Could not restore session.",
            ),
          );
        setUser(data.session?.user ?? null);
        load(false);
      })
      .catch(() => {
        if (mounted) {
          load(false);
          err(
            label(
              "Armazenamento seguro indisponível.",
              "Secure storage unavailable.",
            ),
          );
        }
      });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setUser(session?.user ?? null);
        load(false);
      }
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    const tick = () => left(resendSeconds(until));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [until]);
  useEffect(() => {
    let mounted = true;
    if (user) {
      supabase
        .from("profiles")
        .select("display_name,visibility")
        .eq("id", user.id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (!mounted) return;
          if (error) {
            err(
              label(
                "Perfil indisponível. Tente novamente.",
                "Profile unavailable. Try again.",
              ),
            );
            return;
          }
          setName(data?.display_name ?? "");
          setVisibility(data?.visibility ?? "private");
        });
    }
    return () => {
      mounted = false;
    };
  }, [user?.id]);
  function cooldown() {
    const time = Date.now() + 60000;
    deadline(time);
    localStorage.setItem("clutch-mail-until", String(time));
  }
  async function action(fn: () => Promise<void>, context: "general" | "oauth" = "general") {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    err("");
    msg("");
    try {
      await fn();
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : String(failure);
      const oauthMessage: Record<string, [string, string]> = {
        auth_protocol: ["Não foi possível registrar o retorno ao CLUTCH.", "Could not register the CLUTCH callback."],
        auth_browser: ["Não foi possível abrir o navegador padrão.", "Could not open the default browser."],
        auth_callback: ["A URL de autorização foi rejeitada pelo aplicativo.", "The app rejected the authorization URL."],
        auth_network: ["O provedor não gerou a autorização. Verifique a conexão e tente novamente.", "Provider authorization was not created. Check the connection and try again."],
      };
      err(context === "oauth" && oauthMessage[code] ? label(...oauthMessage[code]) :
        label(
          "Não foi possível concluir. Confira os dados e a conexão. Se houver limite de envio, aguarde antes de tentar novamente.",
          "Unable to complete. Check the details and connection. If sending is rate limited, wait before trying again.",
        ),
      );
    } finally {
      setPassword("");
      lock.current = false;
      wait(false);
    }
  }
  async function sendMail(type: MailKind, first = false) {
    if (seconds > 0) return;
    accept(false);
    mailKind(type);
    localStorage.setItem("clutch-mail-kind", type);
    await prepareCallback();
    let failure: unknown;
    if (type === "recovery") {
      const r = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: CALLBACK,
      });
      failure = r.error;
    } else if (type === "email_change") {
      const r = first
        ? await supabase.auth.updateUser(
            { email },
            { emailRedirectTo: CALLBACK },
          )
        : await supabase.auth.resend({
            type: "email_change",
            email,
            options: { emailRedirectTo: CALLBACK },
          });
      failure = r.error;
    } else if (first) {
      const r = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: CALLBACK },
      });
      failure = r.error;
    } else {
      const r = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: CALLBACK },
      });
      failure = r.error;
    }
    if (failure) throw failure;
    cooldown();
    mailKind(type);
    accept(true);
    setRequested(true);
    msg(
      label(
        "Solicitação aceita pelo servidor. A entrega ainda não foi confirmada. Se o endereço for elegível, você receberá as instruções.",
        "Request accepted by the server. Delivery is not confirmed. If the address is eligible, you will receive instructions.",
      ),
    );
  }
  const emailInput = (
    <label>
      {label("Endereço de e-mail", "Email address")}
      <input
        type="email"
        autoComplete="email"
        required
        maxLength={254}
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          accept(false);
        }}
      />
    </label>
  );
  if (loading)
    return (
      <section className="panel options" aria-busy="true">
        {label("Carregando conta…", "Loading account…")}
      </section>
    );
  return (
    <section className="panel options">
      <h2>
        {welcome ? label("Bem-vindo ao CLUTCH", "Welcome to CLUTCH") : user
          ? label("Sua conta", "Your account")
          : label("Conta opcional", "Optional account")}
      </h2>
      <p>
        {label(
          "Os recursos locais funcionam no modo visitante. Login não envia gravações ou clipes.",
          "Local features work in guest mode. Signing in does not upload recordings or clips.",
        )}
      </p>
      {!SUPABASE_CONFIGURED && <p role="status">{label("Conta online indisponível neste build: configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY em .env.local antes de compilar. O modo visitante funciona offline.", "Online account is unavailable in this build: configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local before building. Guest mode works offline.")}</p>}
      {user ? (
        <>
          {localStorage.getItem("clutch-recovery") === "1" && <p role="status">{label("Defina uma nova senha abaixo para concluir a recuperação.", "Set a new password below to finish recovery.")}</p>}
          <p>{user.email}</p><Suspense fallback={<p>{label("Carregando dados da conta…", "Loading account data…")}</p>}><CloudBackup key={user.id} userId={user.id} t={t}/><Community key={`community-${user.id}`} userId={user.id} t={t}/><Friends key={`friends-${user.id}`} userId={user.id} t={t}/></Suspense>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action(async () => {
                const { error } = await supabase
                  .from("profiles")
                  .upsert({
                    id: user.id,
                    display_name: name.trim(),
                    visibility,
                  });
                if (error) throw error;
                msg(label("Perfil salvo.", "Profile saved."));
              });
            }}
          >
            <fieldset disabled={busy || !SUPABASE_CONFIGURED}>
              <label>
                {label("Nome de exibição", "Display name")}
                <input
                  value={name}
                  minLength={1}
                  maxLength={40}
                  required
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                {label("Visibilidade", "Visibility")}
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                >
                  <option value="private">{label("Privado", "Private")}</option>
                  <option value="public">{label("Público", "Public")}</option>
                </select>
              </label>
              <button>{label("Salvar perfil", "Save profile")}</button>
            </fieldset>
          </form>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action(() => sendMail("email_change", true));
            }}
          >
            <fieldset disabled={busy || !SUPABASE_CONFIGURED}>
              {emailInput}
              <button disabled={seconds > 0}>
                {label("Solicitar alteração de e-mail", "Request email change")}
              </button>
            </fieldset>
          </form>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action(async () => {
                const { error } = await supabase.auth.updateUser({ password });
                if (error) throw error;
                localStorage.removeItem("clutch-recovery");
                msg(label("Senha atualizada.", "Password updated."));
              });
            }}
          >
            <fieldset disabled={busy || !SUPABASE_CONFIGURED}>
              <label>
                {label("Nova senha", "New password")}
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button>{label("Atualizar senha", "Update password")}</button>
            </fieldset>
          </form>
          <button
            disabled={busy}
            onClick={() =>
              void action(async () => {
                const { error } = await supabase.auth.signOut({
                  scope: "local",
                });
                if (error) throw error;
                localStorage.setItem("clutch-entry", "guest");
                accept(false);
                msg(
                  label(
                    "Sessão encerrada neste dispositivo.",
                    "Signed out on this device.",
                  ),
                );
              })
            }
          >
            {label("Sair e usar como visitante", "Sign out and use guest mode")}
          </button>
          <hr />
          <details>
            <summary>
              {label("Excluir conta online", "Delete online account")}
            </summary>
            <p>
              {label(
                "A exclusão remove os dados online. Os arquivos locais permanecem. Digite DELETE para confirmar.",
                "Deletion removes online data. Local files remain. Type DELETE to confirm.",
              )}
            </p>
            <input
              aria-label={label(
                "Confirmação de exclusão",
                "Deletion confirmation",
              )}
              value={deletion}
              onChange={(e) => setDeletion(e.target.value)}
            />
            <button
              disabled={busy || deletion !== "DELETE"}
              onClick={() =>
                void action(async () => {
                  const { error } = await supabase.rpc("delete_own_account", {
                    confirmation: "DELETE",
                  });
                  if (error) throw error;
                  await supabase.auth.signOut({ scope: "local" });
                  msg(
                    label("Conta online excluída.", "Online account deleted."),
                  );
                })
              }
            >
              {label("Excluir definitivamente", "Permanently delete")}
            </button>
          </details>
        </>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action(async () => {
                const { error } = await supabase.auth.signInWithPassword({
                  email,
                  password,
                });
                if (error) throw error;
                accept(false);
              });
            }}
          >
            <fieldset disabled={busy || !SUPABASE_CONFIGURED}>
              {emailInput}
              <label>
                {label("Senha", "Password")}
                <input
                  type="password"
                  autoComplete="current-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button className="primary">{label("Entrar", "Sign in")}</button>
              <button
                type="button"
                disabled={
                  seconds > 0 || password.length < 8 || !email.includes("@")
                }
                onClick={() => void action(() => sendMail("signup", true))}
              >
                {label("Criar conta", "Create account")}
              </button>
              <button
                type="button"
                disabled={seconds > 0 || !email.includes("@")}
                onClick={() => void action(() => sendMail("recovery"))}
              >
                {label("Recuperar senha", "Reset password")}
              </button>
            </fieldset>
          </form>
          <div className="row">
            <button
              className="provider google-provider"
              disabled={busy || !SUPABASE_CONFIGURED}
              onClick={() => void action(() => oauth("google"), "oauth")}
            >
              <img src={googleG} alt="" />{label("Continuar com Google", "Continue with Google")}
            </button>
            <button
              className="provider discord-provider"
              disabled={busy || !SUPABASE_CONFIGURED}
              onClick={() => void action(() => oauth("discord"), "oauth")}
            >
              <img src={discordSymbol} alt="" />{label("Continuar com Discord", "Continue with Discord")}
            </button>
          </div>
          {welcome && <button className="guest-entry" disabled={busy} onClick={onGuest}>{label("Continuar como visitante", "Continue as guest")}</button>}
        </>
      )}
      {busy && (
        <p role="status" aria-live="polite">
          {label("Processando solicitação…", "Processing request…")}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {accepted && (
        <div className="warning" role="status">
          <p>{t(EMAIL_PT, EMAIL_EN)}</p>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {requested && <div className="row">
        <button
          disabled={busy || !SUPABASE_CONFIGURED || seconds > 0 || !email.includes("@")}
          onClick={() => void action(() => sendMail(kind))}
        >
          {seconds > 0
            ? label("Reenviar em ", "Resend in ") + seconds + "s"
            : label("Reenviar e-mail", "Resend email")}
        </button>
      </div>}
      {((!user && kind !== "email_change") || (user && kind === "email_change")) && (
        <form onSubmit={(e) => { e.preventDefault(); void action(async () => {
          if (kind === "recovery") localStorage.setItem("clutch-recovery", "1");
          const { error } = await supabase.auth.verifyOtp({ email, token: otp, type: kind === "signup" ? "email" : kind });
          if (error) { localStorage.removeItem("clutch-recovery"); throw error; }
          setOtp("");
          msg(kind === "email_change" ? label("Código de alteração confirmado.", "Email change code confirmed.") : kind === "recovery"
            ? label("Código confirmado. Defina uma nova senha na seção Conta.", "Code confirmed. Set a new password in Account.")
            : label("Conta confirmada.", "Account confirmed."));
        }); }}>
          <fieldset disabled={busy || !SUPABASE_CONFIGURED}>
            <label>{label("Código do e-mail", "Email code")}
              <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" minLength={6} maxLength={8} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} />
            </label>
            <button disabled={!email.includes("@") || !/^[0-9]{6,8}$/.test(otp)}>{label("Confirmar código", "Confirm code")}</button>
          </fieldset>
        </form>
      )}
      <p>
        {label(
          "Você pode corrigir o endereço no campo acima. O prazo de reenvio também vale após a correção.",
          "You can correct the address in the field above. The resend timer also applies after correction.",
        )}
      </p>
    </section>
  );
}
