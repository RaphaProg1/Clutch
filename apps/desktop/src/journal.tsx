import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { clock, type RecordRow, type Translate } from "./data";
type Match = {
  id: number;
  segment: number;
  start: number;
  end: number;
  mode: string;
  peripheral: string;
  reviewed: boolean;
  date: number;
};
type Note = {
  id: number;
  match_id: number;
  ms: number;
  category: string;
  positive: boolean;
  severity: number;
  confidence: number;
  note: string;
};
type Profile = {
  name: string;
  matches: number;
  eligible: boolean;
  categories: {
    category: string;
    priority: number | null;
    support: number;
    count: number;
  }[];
};
type JournalData = {
  matches: Match[];
  observations: Note[];
  profiles: Profile[];
};
export function Journal({
  rows,
  t,
  onOpen,
}: {
  rows: RecordRow[];
  t: Translate;
  onOpen: (r: RecordRow) => void;
}) {
  const [data, set] = useState<JournalData>({
    matches: [],
    observations: [],
    profiles: [],
  });
  const [error, err] = useState("");
  const [segment, seg] = useState(0),
    [start, from] = useState(0),
    [end, to] = useState(0),
    [mode, game] = useState("BR Solo"),
    [peripheral, input] = useState("mouse"),
    [reviewed, check] = useState(false);
  const [selected, select] = useState(0),
    [ms, time] = useState(0),
    [category, cat] = useState("aim"),
    [positive, pos] = useState(false),
    [severity, sev] = useState(2),
    [confidence, conf] = useState(0.8),
    [note, text] = useState("");
  const [busy, wait] = useState(false);
  const [operationMessage, setOperationMessage] = useState("");
  async function refresh() {
    set(await invoke("journal"));
  }
  useEffect(() => {
    refresh().catch((e) => err(String(e)));
  }, []);
  async function act(command: string, args: Record<string, unknown>) {
    wait(true);
    try {
      await invoke(command, args);
      await refresh();
      err("");
    } catch (e) {
      err(String(e));
    } finally {
      wait(false);
    }
  }
  async function exportClips(id: number) {
    wait(true);
    setOperationMessage("");
    try {
      const count = await invoke<number | null>("export_match_clips", { id });
      if (count !== null) setOperationMessage(t(`${count} clipes novos exportados. Arquivos existentes foram preservados.`, `${count} new clips exported. Existing files were preserved.`));
      err("");
    } catch (failure) {
      err(String(failure));
    } finally {
      wait(false);
    }
  }
  async function exportReport(id: number) {
    wait(true);
    setOperationMessage("");
    try {
      if (await invoke<boolean>("export_match_report", { id })) setOperationMessage(t("Relatório JSON exportado com anotações do jogador.", "JSON report exported with player annotations."));
      err("");
    } catch (failure) {
      err(String(failure));
    } finally {
      wait(false);
    }
  }
  const names: Record<string, string> = {
    aim: t("Mira", "Aim"),
    position: t("Posicionamento", "Positioning"),
    movement: t("Movimentação", "Movement"),
    resources: t("Recursos", "Resources"),
    build: t("Construção", "Building"),
    edit: t("Edição", "Editing"),
    team: t("Equipe", "Team"),
  };
  return (
    <div className="options panel">
      <h2>{t("Partidas e aprendizado", "Matches and learning")}</h2>
      <p>
        {t(
          "Delimite partidas completas e revise as evidências. Estas anotações são suas avaliações manuais.",
          "Mark complete matches and review evidence. These annotations are your manual assessments.",
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void act("save_match", {
            data: {
              segment,
              start_ms: Math.round(start * 1000),
              end_ms: Math.round(end * 1000),
              mode,
              peripheral,
              reviewed,
            },
          });
        }}
      >
        <fieldset disabled={busy}>
          <label>
            {t("Gravação", "Recording")}
            <select
              required
              value={segment}
              onChange={(e) => {
                seg(+e.target.value);
                to(
                  (rows.find((r) => r.id === +e.target.value)?.duration ?? 0) /
                    1000,
                );
              }}
            >
              <option value={0}>—</option>
              {rows
                .filter((r) => r.status === "ready")
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    #{r.id} · {clock(r.duration)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {t("Modo", "Mode")}
            <select value={mode} onChange={(e) => game(e.target.value)}>
              {[
                "BR Solo",
                "BR Duo",
                "BR Trio",
                "BR Squad",
                "Zero Build Solo",
                "Zero Build Duo",
                "Zero Build Trio",
                "Zero Build Squad",
                "Ranked",
                "Reload",
                "FNCS",
                "Tournament",
              ].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            {t("Início em segundos", "Start in seconds")}
            <input
              required
              type="number"
              step=".001"
              min="0"
              value={start}
              onChange={(e) => from(+e.target.value)}
            />
          </label>
          <label>
            {t("Fim em segundos", "End in seconds")}
            <input
              required
              type="number"
              step=".001"
              min=".001"
              value={end}
              onChange={(e) => to(+e.target.value)}
            />
          </label>
          <label>
            {t("Periférico", "Input")}
            <select value={peripheral} onChange={(e) => input(e.target.value)}>
              <option value="mouse">
                {t("Mouse e teclado", "Mouse and keyboard")}
              </option>
              <option value="controller">{t("Controle", "Controller")}</option>
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => check(e.target.checked)}
            />
            {t("Revisei a partida completa", "I reviewed the full match")}
          </label>
          <button disabled={!segment} className="primary">
            {t("Salvar partida", "Save match")}
          </button>
        </fieldset>
      </form>
      <h2>{t("Evidências cronológicas", "Chronological evidence")}</h2>
      <p>{t("Carregue uma evidência no formulário para corrigir avaliação, gravidade, confiança ou nota. Alterar o instante ou a categoria cria uma nova evidência.", "Load evidence into the form to correct assessment, severity, confidence or note. Changing the timestamp or category creates a new observation.")}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void act("annotate", {
            data: {
              match_id: selected,
              ms: Math.round(ms * 1000),
              category,
              positive,
              severity,
              confidence,
              note,
            },
          });
        }}
      >
        <fieldset disabled={busy}>
          <label>
            {t("Partida", "Match")}
            <select
              required
              value={selected}
              onChange={(e) => {
                select(+e.target.value);
                time(
                  (data.matches.find((m) => m.id === +e.target.value)?.start ??
                    0) / 1000,
                );
              }}
            >
              <option value={0}>—</option>
              {data.matches.map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.id} · {m.mode} · {clock(m.start)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Instante no vídeo (s)", "Video timestamp (s)")}
            <input
              required
              type="number"
              step=".001"
              min="0"
              value={ms}
              onChange={(e) => time(+e.target.value)}
            />
          </label>
          <label>
            {t("Categoria", "Category")}
            <select value={category} onChange={(e) => cat(e.target.value)}>
              {Object.entries(names).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Avaliação", "Assessment")}
            <select value={+positive} onChange={(e) => pos(!!+e.target.value)}>
              <option value={0}>
                {t("Erro / oportunidade", "Mistake / opportunity")}
              </option>
              <option value={1}>{t("Acerto", "Good decision")}</option>
            </select>
          </label>
          <label>
            {t("Gravidade 1–3", "Severity 1–3")}
            <input
              type="number"
              min="1"
              max="3"
              value={severity}
              onChange={(e) => sev(+e.target.value)}
            />
          </label>
          <label>
            {t("Confiança pessoal 0–1", "Personal confidence 0–1")}
            <input
              type="number"
              step=".05"
              min="0"
              max="1"
              value={confidence}
              onChange={(e) => conf(+e.target.value)}
            />
          </label>
          <label>
            {t("Evidência observada", "Observed evidence")}
            <input
              required
              maxLength={1000}
              value={note}
              onChange={(e) => text(e.target.value)}
            />
          </label>
          <button disabled={!selected}>
            {t("Salvar evidência", "Save evidence")}
          </button>
        </fieldset>
      </form>
      {error && (
        <p role="alert">
          {error === "overlap"
            ? t(
                "Intervalos se sobrepõem ou excluem evidências existentes.",
                "Intervals overlap or exclude existing evidence.",
              )
            : error}
        </p>
      )}
      {operationMessage && <p role="status">{operationMessage}</p>}
      {data.matches.map((m) => (
        <section key={m.id} className="detail">
          <hr />
          <div className="row">
            <strong>
              #{m.id} · {m.mode} · {m.peripheral} · {clock(m.start)}–
              {clock(m.end)}
            </strong>
            <button
              onClick={() => {
                const r = rows.find((r) => r.id === m.segment);
                if (r) onOpen(r);
              }}
            >
              {t("Abrir vídeo", "Open video")}
            </button>
            <button disabled={busy} onClick={() => void exportReport(m.id)}>{t("Exportar relatório", "Export report")}</button>
            {m.reviewed && data.observations.some((observation) => observation.match_id === m.id && observation.confidence > 0) && <button disabled={busy} onClick={() => void exportClips(m.id)}>{t("Exportar clipes das evidências", "Export evidence clips")}</button>}
          </div>
          {data.observations
            .filter((o) => o.match_id === m.id)
            .map((o) => (
              <div key={o.id} className="row">
                <p>{clock(o.ms)} · {names[o.category]} · {o.positive ? "+" : "−"}{o.severity} · {Math.round(o.confidence * 100)}% · {o.note}</p>
                <button disabled={busy} onClick={() => { select(o.match_id); time(o.ms / 1000); cat(o.category); pos(o.positive); sev(o.severity); conf(o.confidence); text(o.note); }}>{t("Carregar valores", "Load values")}</button>
                <button disabled={busy} aria-label={t("Excluir evidência", "Delete evidence")} onClick={() => { if (window.confirm(t("Excluir esta evidência?", "Delete this evidence?"))) void act("delete_observation", { id: o.id }); }}>{t("Excluir", "Delete")}</button>
              </div>
            ))}
          <label>
            <input
              type="checkbox"
              checked={m.reviewed}
              onChange={(e) =>
                void act("save_match", {
                  data: {
                    segment: m.segment,
                    start_ms: m.start,
                    end_ms: m.end,
                    mode: m.mode,
                    peripheral: m.peripheral,
                    reviewed: e.target.checked,
                  },
                })
              }
            />{" "}
            {t("Incluir no aprendizado", "Include in learning")}
          </label>
        </section>
      ))}
      <hr />
      <h2>{t("Prioridades pessoais", "Personal priorities")}</h2>
      <p>
        {t(
          "Peso reduzido à metade a cada 30 dias. Sete partidas revisadas habilitam sugestões. Confiança depende da cobertura das suas anotações, sem nota automática de habilidade.",
          "Weight halves every 30 days. Seven reviewed matches enable suggestions. Confidence depends on annotation coverage, without an automatic skill score.",
        )}
      </p>
      {data.profiles.map((p) => (
        <section key={p.name}>
          <h2>
            {p.name} · {p.matches}/7+
          </h2>
          {!p.eligible ? (
            <p>{t("Coletando evidências", "Collecting evidence")}</p>
          ) : (
            p.categories
              .filter((c) => c.priority !== null)
              .sort((a, b) => b.priority! - a.priority!)
              .map((c) => (
                <p key={c.category}>
                  {names[c.category]} ·{" "}
                  {t("Prioridade observada", "Observed priority")}{" "}
                  {Math.round(c.priority! * 100)}% · {c.count}{" "}
                  {t("anotações", "annotations")} ·{" "}
                  {t("Suporte ponderado", "Weighted support")}{" "}
                  {c.support.toFixed(1)}
                  {c.priority! > 0.4
                    ? " · " +
                      t(
                        "Reserve 5 minutos para praticar esta categoria e revise na próxima partida.",
                        "Practice this category for 5 minutes and review it next match.",
                      )
                    : ""}
                </p>
              ))
          )}
        </section>
      ))}
    </div>
  );
}
