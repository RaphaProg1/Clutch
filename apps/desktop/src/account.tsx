import { Community } from "./community";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase, oauth, prepareCallback } from "./auth";
import { CALLBACK, EMAIL_PT, EMAIL_EN, resendSeconds } from "./auth-policy";
import type { Translate } from "./data";

import {CloudBackup} from "./cloud-backup";
type MailKind = "signup" | "recovery" | "email_change";
export function Account({ t }: { t: Translate }) {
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
    [kind, mailKind] = useState<MailKind>("signup");
  const [until, deadline] = useState(
      Number(localStorage.getItem("clutch-mail-until") ?? 0),
    ),
    [seconds, left] = useState(0);
  const [deletion, setDeletion] = useState("");
  const lock = useRef(false);
  const label = (pt: string, en: string) => t(pt, en);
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
  async function action(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    err("");
    msg("");
    try {
      await fn();
    } catch {
      err(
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
    cooldown();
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
    mailKind(type);
    accept(true);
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
        {user
          ? label("Sua conta", "Your account")
          : label("Conta opcional", "Optional account")}
      </h2>
      <p>
        {label(
          "Os recursos locais funcionam no modo visitante. Login não envia gravações ou clipes.",
          "Local features work in guest mode. Signing in does not upload recordings or clips.",
        )}
      </p>
      {user ? (
        <>
          <p>{user.email}</p><CloudBackup key={user.id} userId={user.id} t={t}/><Community key={`community-${user.id}`} userId={user.id} t={t}/>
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
            <fieldset disabled={busy}>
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
            <fieldset disabled={busy}>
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
                msg(label("Senha atualizada.", "Password updated."));
              });
            }}
          >
            <fieldset disabled={busy}>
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
            <fieldset disabled={busy}>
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
              disabled={busy}
              onClick={() => void action(() => oauth("google"))}
            >
              Google
            </button>
            <button
              disabled={busy}
              onClick={() => void action(() => oauth("discord"))}
            >
              Discord
            </button>
          </div>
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
      <div className="row">
        <button
          disabled={busy || seconds > 0 || !email.includes("@")}
          onClick={() => void action(() => sendMail(kind))}
        >
          {seconds > 0
            ? label("Reenviar em ", "Resend in ") + seconds + "s"
            : label("Reenviar e-mail", "Resend email")}
        </button>
      </div>
      <p>
        {label(
          "Você pode corrigir o endereço no campo acima. O prazo de reenvio também vale após a correção.",
          "You can correct the address in the field above. The resend timer also applies after correction.",
        )}
      </p>
    </section>
  );
}
