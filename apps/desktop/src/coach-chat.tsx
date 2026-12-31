import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { diagnose, type CoachData } from "./coach-engine";
import { clock, type Translate } from "./data";

type Message = { id: number; date: number; q: string; a: string };
const aliases: Record<string, RegExp> = {
  aim: /mira|aim|tracking|flick/i,
  position: /posi|cover|cobertura/i,
  movement: /mov|strafe/i,
  build: /build|constru/i,
  edit: /edit/i,
  resources: /recurso|invent|resource/i,
  team: /equipe|team|squad/i,
};

export function CoachChat({ data, mode, peripheral, t }: { data: CoachData; mode: string; peripheral: string; t: Translate }) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const result = diagnose(data, mode, peripheral);
  useEffect(() => {
    let active = true;
    invoke<Message[]>("chat_history", { mode, peripheral })
      .then((messages) => { if (active) setHistory(messages); })
      .catch(() => { if (active) setError(t("Histórico da conversa indisponível.", "Conversation history unavailable.")); });
    return () => { active = false; };
  }, [mode, peripheral]);

  function answer(q: string): string {
    const matchId = /(?:partida|match)\s*#?(\d+)/i.exec(q)?.[1];
    if (matchId) {
      const match = data.matches.find((m) => m.id === Number(matchId) && m.reviewed && m.mode === mode && m.peripheral === peripheral);
      const evidence = match ? data.observations.filter((e) => e.match_id === match.id && e.confidence > 0).slice(0, 8) : [];
      return evidence.length
        ? t(`Partida #${matchId}, observações revisadas: `, `Match #${matchId}, reviewed observations: `) + evidence.map((e) => `${clock(e.ms)} ${e.note || e.category} (${Math.round(e.confidence * 100)}%)`).join("; ")
        : t("Não há observações revisadas para essa partida neste perfil.", "No reviewed observations for that match in this profile.");
    }
    const category = Object.keys(aliases).find((key) => aliases[key].test(q));
    const candidates = result.eligible ? result.recommendations : result.categories.filter((c) => c.evidence.length > 0);
    const rec = category ? candidates.find((item) => item.category === category) : candidates[0];
    if (!rec) return result.eligible
      ? t("Não tenho evidência suficiente para responder sobre esse aspecto.", "I lack sufficient evidence for this aspect.")
      : t(`Há ${result.matches} de sete partidas revisadas neste perfil. Ainda não há evidência suficiente para responder.`, `There are ${result.matches} of seven reviewed matches in this profile. There is not enough evidence to answer yet.`);
    const prefix = result.eligible
      ? t(`Prioridade observada: ${rec.category} (${Math.round(rec.priority * 100)}%). Evidência em ${rec.support} partidas. `, `Observed priority: ${rec.category} (${Math.round(rec.priority * 100)}%). Evidence in ${rec.support} matches. `)
      : t(`Análise preliminar (${result.matches}/7 partidas): ${rec.category}. Ainda não é uma recomendação personalizada consolidada. `, `Preliminary analysis (${result.matches}/7 matches): ${rec.category}. This is not yet a consolidated personal recommendation. `);
    return prefix + rec.evidence.map((e) => `#${e.match_id} ${clock(e.ms)}: ${e.note || e.category} (${Math.round(e.confidence * 100)}%)`).join("; ");
  }

  async function ask() {
    const q = question.trim();
    if (!q || busy) return;
    const a = answer(q);
    setBusy(true);
    setError("");
    try {
      await invoke("save_chat", { mode, peripheral, question: q, answer: a });
      setHistory(await invoke<Message[]>("chat_history", { mode, peripheral }));
      setQuestion("");
    } catch {
      setError(t("Não foi possível salvar a resposta localmente.", "Could not save the answer locally."));
    } finally {
      setBusy(false);
    }
  }
  return <article><h3>{t("Consulta ao treinador local", "Local coach query")}</h3><p>{t("Respostas por regras e evidências revisadas, sem modelo generativo. O histórico é salvo neste computador por modalidade e periférico.", "Answers from rules and reviewed evidence, without a generative model. History is saved on this computer by mode and input device.")}</p>{history.map((item) => <div key={item.id}><strong>{item.q}</strong><p>{item.a}</p></div>)}{history.length > 0 && <button disabled={busy} onClick={() => { if (!window.confirm(t("Apagar esta conversa local?", "Delete this local conversation?"))) return; setBusy(true); void invoke("clear_chat", { mode, peripheral }).then(() => setHistory([])).catch(() => setError(t("Não foi possível apagar a conversa.", "Could not delete the conversation."))).finally(() => setBusy(false)); }}>{t("Apagar conversa", "Delete conversation")}</button>}{error && <p role="alert">{error}</p>}<form onSubmit={(event) => { event.preventDefault(); void ask(); }}><input value={question} maxLength={500} onChange={(event) => setQuestion(event.target.value)} placeholder={t("Como melhorar minha mira?", "How can I improve my aim?")} aria-label={t("Pergunta ao treinador", "Question for coach")} /><button type="submit" disabled={busy}>{busy ? t("Salvando…", "Saving…") : t("Perguntar", "Ask")}</button></form></article>;
}
