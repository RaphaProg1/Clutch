import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { diagnose, type CoachData } from "./coach-engine";
import { clock, type Translate } from "./data";

type Message = { id: number; date: number; q: string; a: string };
type ModelStatus = { ready: boolean; downloading: boolean; downloaded: number; total: number; cpu: boolean; vulkan: boolean; model: string };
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
  const [model, setModel] = useState<ModelStatus>();
  const [backend, setBackend] = useState<"cpu" | "vulkan">("cpu");
  const [installing, setInstalling] = useState(false);
  const result = diagnose(data, mode, peripheral);
  useEffect(() => {
    let active = true;
    const refresh = () => { void invoke<ModelStatus>("ai_model_status").then((status) => { if (active) { setModel(status); if (status.vulkan) setBackend((previous) => previous === "cpu" && !status.cpu ? "vulkan" : previous); } }).catch(() => undefined); };
    refresh();
    const timer = window.setInterval(refresh, 1200);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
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
    setBusy(true);
    setError("");
    try {
      if (model?.ready) {
        await invoke("ai_respond", { mode, peripheral, question: q, backend, english: t("pt", "en") === "en" });
      } else {
        const a = answer(q);
        await invoke("save_chat", { mode, peripheral, question: q, answer: a });
      }
      setHistory(await invoke<Message[]>("chat_history", { mode, peripheral }));
      setQuestion("");
    } catch (cause) {
      const code = String(cause);
      setError(code.includes("deferred") ? t("A inferência foi interrompida porque o Fortnite iniciou ou o tempo se esgotou.", "Inference stopped because Fortnite started or the time limit expired.") : code.includes("model_hash") ? t("O modelo local está ausente ou não passou na verificação de integridade.", "Local model is missing or failed integrity verification.") : t("A resposta local falhou. Tente CPU ou verifique o runtime.", "Local response failed. Try CPU or check the runtime."));
    } finally {
      setBusy(false);
    }
  }
  return <article><h3>{t("Treinador local", "Local coach")}</h3><p>{model?.ready ? t("Qwen3 local. Respostas sobre seu desempenho usam apenas observações revisadas; confirme as referências antes de agir.", "Local Qwen3. Performance answers use reviewed observations; check references before acting.") : t("Ative o modelo local para conversa livre. Sem ele, as respostas por regras continuam disponíveis.", "Enable the local model for open conversation. Rule-based answers remain available without it.")}</p>
    {model && <section><strong>{model.model}</strong><p>{model.ready ? t("Modelo instalado", "Model installed") : model.downloading || installing ? t(`Baixando ${Math.round(100 * model.downloaded / model.total)}%`, `Downloading ${Math.round(100 * model.downloaded / model.total)}%`) : t("Download opcional: 1,28 GB", "Optional download: 1.28 GB")}</p>
      {model.ready ? <><label>{t("Processamento", "Processing")} <select value={backend} onChange={(e) => setBackend(e.target.value as "cpu" | "vulkan")}><option value="cpu">CPU</option>{model.vulkan && <option value="vulkan">Vulkan GPU</option>}</select></label><button disabled={busy} onClick={() => { if (!window.confirm(t("Remover o modelo local?", "Remove the local model?"))) return; void invoke("ai_model_remove").then(() => setModel({ ...model, ready: false })).catch(() => setError(t("Não foi possível remover o modelo.", "Could not remove model."))); }}>{t("Remover modelo", "Remove model")}</button></> : model.downloading || installing ? <button onClick={() => void invoke("ai_model_cancel")}>{t("Cancelar download", "Cancel download")}</button> : <button onClick={() => { setInstalling(true); setError(""); void invoke("ai_model_install").then(() => setModel({ ...model, ready: true })).catch(() => setError(t("Download ou verificação falhou. Verifique a conexão e tente novamente.", "Download or verification failed. Check connection and retry."))).finally(() => setInstalling(false)); }}>{t("Baixar modelo verificado", "Download verified model")}</button>}</section>}
    {history.map((item) => <div key={item.id}><strong>{item.q}</strong><p style={{whiteSpace:"pre-wrap"}}>{item.a}</p></div>)}{history.length > 0 && <button disabled={busy} onClick={() => { if (!window.confirm(t("Apagar esta conversa local?", "Delete this local conversation?"))) return; setBusy(true); void invoke("clear_chat", { mode, peripheral }).then(() => setHistory([])).catch(() => setError(t("Não foi possível apagar a conversa.", "Could not delete the conversation."))).finally(() => setBusy(false)); }}>{t("Apagar conversa", "Delete conversation")}</button>}{error && <p role="alert">{error}</p>}<form onSubmit={(event) => { event.preventDefault(); void ask(); }}><input value={question} maxLength={500} onChange={(event) => setQuestion(event.target.value)} placeholder={t("Como melhorar minha mira?", "How can I improve my aim?")} aria-label={t("Pergunta ao treinador", "Question for coach")} /><button type="submit" disabled={busy}>{busy ? t("Respondendo…", "Answering…") : t("Perguntar", "Ask")}</button></form></article>;
}
