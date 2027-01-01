import { useRef, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./auth";
import type { Translate } from "./data";

const modes = ["battle_royale", "zero_build", "ranked", "reload", "competitive"] as const;

export function Onboarding({ user, t, onComplete }: {
  user: User;
  t: Translate;
  onComplete: () => void;
}) {
  const initialName = String(user.user_metadata?.name ?? user.user_metadata?.full_name ?? "").slice(0, 40);
  const [name, setName] = useState(initialName);
  const [experience, setExperience] = useState("");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [level, setLevel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    if (!name.trim() || favorites.length === 0) {
      setError(t("Informe um nome e ao menos um modo favorito.", "Enter a name and at least one favorite mode."));
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const { data: existing, error: lookupError } = await supabase.from("profiles")
        .select("visibility").eq("id", user.id).maybeSingle();
      if (lookupError) throw lookupError;
      const { error: profileError } = await supabase.from("profiles").upsert({
        id: user.id,
        display_name: name.trim(),
        visibility: existing?.visibility ?? "private",
      });
      if (profileError) throw profileError;
      const { error: metadataError } = await supabase.auth.updateUser({ data: {
        clutch_onboarding_v1: true,
        clutch_experience: experience,
        clutch_favorite_modes: favorites,
        clutch_level: level,
      } });
      if (metadataError) throw metadataError;
      onComplete();
    } catch {
      setError(t("Não foi possível salvar seu perfil. Confira a conexão e tente novamente.", "Could not save your profile. Check your connection and try again."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <div className="welcome-screen onboarding-screen">
    <div className="welcome-copy">
      <div className="welcome-mark">CLUTCH<span>.</span></div>
      <p>Play. Analyze. Improve. Repeat.</p>
      <h1>{t("Vamos conhecer seu jogo.", "Let's get to know your game.")}</h1>
      <p>{t("Essas respostas ajudam a organizar seu perfil. O coaching só usa resultados reais de partidas analisadas.", "These answers help organize your profile. Coaching uses actual results from analyzed matches.")}</p>
    </div>
    <form className="panel options onboarding-form" onSubmit={(event) => void save(event)}>
      <h2>{t("Primeiro acesso", "First sign-in")}</h2>
      <p>{t("Seu perfil começa privado. Essas respostas não substituem análises de partidas.", "Your profile starts private. These answers do not replace match analysis.")}</p>
      <fieldset disabled={busy}>
        <label>{t("Como quer ser chamado?", "What should we call you?")}
          <input value={name} onChange={(event) => setName(event.target.value)} minLength={1} maxLength={40} required autoFocus autoComplete="nickname" />
        </label>
        <label>{t("Há quanto tempo você joga?", "How long have you played?")}
          <select value={experience} onChange={(event) => setExperience(event.target.value)} required>
            <option value="">{t("Selecione", "Select")}</option>
            <option value="under_6_months">{t("Menos de 6 meses", "Less than 6 months")}</option>
            <option value="6_to_12_months">{t("De 6 a 12 meses", "6 to 12 months")}</option>
            <option value="1_to_3_years">{t("De 1 a 3 anos", "1 to 3 years")}</option>
            <option value="over_3_years">{t("Mais de 3 anos", "Over 3 years")}</option>
          </select>
        </label>
        <fieldset className="onboarding-modes">
          <legend>{t("Modos favoritos", "Favorite modes")}</legend>
          {modes.map((mode) => <label key={mode} className="onboarding-mode">
            <input type="checkbox" checked={favorites.includes(mode)} onChange={(event) => setFavorites((old) => event.target.checked ? [...old, mode] : old.filter((item) => item !== mode))} />
            {({ battle_royale: "Battle Royale", zero_build: "Zero Build", ranked: "Ranked", reload: "Reload", competitive: t("Competitivo", "Competitive") })[mode]}
          </label>)}
        </fieldset>
        <label>{t("Como avalia seu nível hoje?", "How would you rate your current level?")}
          <select value={level} onChange={(event) => setLevel(event.target.value)} required>
            <option value="">{t("Selecione", "Select")}</option>
            <option value="beginner">{t("Iniciante", "Beginner")}</option>
            <option value="intermediate">{t("Intermediário", "Intermediate")}</option>
            <option value="advanced">{t("Avançado", "Advanced")}</option>
            <option value="competitive">{t("Competitivo", "Competitive")}</option>
          </select>
        </label>
      </fieldset>
      {error && <p className="onboarding-error" role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? t("Salvando…", "Saving…") : t("Começar", "Get started")}</button>
      <button type="button" className="onboarding-later" disabled={busy} onClick={onComplete}>{t("Preencher depois", "Complete later")}</button>
    </form>
  </div>;
}
