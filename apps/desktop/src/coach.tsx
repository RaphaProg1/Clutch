import { CoachChat } from "./coach-chat";
import { ProgressChart } from "./progress-chart";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { diagnose, type CoachData } from "./coach-engine";
import { clock, type Translate } from "./data";
export function Coach({ t }: { t: Translate }) {
  const [data, setData] = useState<CoachData>();
  const [profile, setProfile] = useState("");
  const [error, setError] = useState("");
  const [challengeMessage, setChallengeMessage] = useState("");
  useEffect(() => {
    invoke<CoachData>("journal")
      .then(setData)
      .catch((e) => setError(String(e)));
  }, []);
  const profiles = [
    ...new Set(
      (data?.matches ?? [])
        .filter((m) => m.reviewed)
        .map((m) => JSON.stringify([m.mode, m.peripheral])),
    ),
  ];
  const selected = profiles.includes(profile) ? profile : profiles[0];
  const [mode, peripheral] = selected
    ? (JSON.parse(selected) as string[])
    : ["", ""];
  const result = data && diagnose(data, mode, peripheral);
  const drills: Record<string, [string, string]> = {
    aim: [
      "10 min de tracking e flick; priorize precisão antes de velocidade.",
      "10 min tracking and flicks; prioritize accuracy over speed.",
    ],
    position: [
      "Nas próximas partidas, procure cobertura antes de iniciar confrontos.",
      "In your next matches, seek cover before initiating fights.",
    ],
    movement: [
      "Pratique deslocamento lateral e mudanças de direção por 10 min.",
      "Practice strafing and direction changes for 10 min.",
    ],
    resources: [
      "Revise inventário e recursos antes de cada rotação.",
      "Review inventory and resources before each rotation.",
    ],
    build: [
      "Pratique proteção e construção econômica por 10 min.",
      "Practice protective and economical building for 10 min.",
    ],
    edit: [
      "Pratique edições controladas por 10 min, priorizando consistência.",
      "Practice controlled edits for 10 min, prioritizing consistency.",
    ],
    team: [
      "Combine cobertura e chamadas de rotação antes da partida.",
      "Agree on cover and rotation calls before the match.",
    ],
  };
  return (
    <section className="options panel">
      <h2>{t("Treinador baseado em evidências", "Evidence-based coach")}</h2>
      <p>
        {t(
          "Análise estatística local de anotações revisadas. O chat e os eventos visuais aparecem separadamente abaixo.",
          "Local statistical analysis of reviewed annotations. Chat and visual events appear separately below.",
        )}
      </p>
      {error && <p role="alert">{error}</p>}
      {challengeMessage && <p role="status">{challengeMessage}</p>}
      {profiles.length > 0 && (
        <select value={selected} onChange={(e) => setProfile(e.target.value)}>
          {profiles.map((p) => (
            <option key={p} value={p}>
              {(JSON.parse(p) as string[]).join(" / ")}
            </option>
          ))}
        </select>
      )}
      {data && selected && <CoachChat key={selected} {...{data,mode,peripheral,t}} />}
      {data && selected && <ProgressChart key={`progress-${selected}`} {...{data,mode,peripheral,t}} />}
      {result && (
        <>
          <p>
            {result.matches} / 7{" "}
            {t("partidas revisadas (mínimo)", "reviewed matches (minimum)")}
          </p>
          {!result.eligible && (
            <p>
              {t(
                "Continue registrando partidas deste perfil.",
                "Keep recording matches for this profile.",
              )}
            </p>
          )}
          {result.eligible && !result.recommendations.length && (
            <p>
              {t(
                "Evidência insuficiente para recomendar mudanças.",
                "Insufficient evidence to recommend changes.",
              )}
            </p>
          )}
          {result.recommendations.slice(0, 3).map((c) => (
            <article key={c.category}>
              <h3>
                {c.category} · {Math.round(c.priority * 100)}%{" "}
                {t("prioridade observada", "observed priority")}
              </h3>
              <p>
                {c.support}{" "}
                {t("partidas com evidência", "matches with evidence")}
              </p>
              <p>
                {drills[c.category]
                  ? t(...drills[c.category])
                  : t(
                      "Revise os clipes relacionados.",
                      "Review related clips.",
                    )}
              </p>
              {(c.category === "aim" || c.category === "movement") && <button onClick={() => { void invoke<number>("create_challenge",{mode,peripheral,category:c.category}).then(() => setChallengeMessage(t("Desafio criado no Centro de Treinamento.","Challenge created in Training Center."))).catch(() => setChallengeMessage(t("Não foi possível criar o desafio com esta evidência.","Could not create a challenge from this evidence."))); }}>{t("Criar desafio de treino", "Create training challenge")}</button>}
              <ul>
                {c.evidence.map((e) => (
                  <li key={`${e.match_id}-${e.ms}`}>
                    #{e.match_id} · {clock(e.ms)} — {e.note || e.category}
                  </li>
                ))}
              </ul>
            </article>
          ))}{" "}
        </>
      )}
    </section>
  );
}
