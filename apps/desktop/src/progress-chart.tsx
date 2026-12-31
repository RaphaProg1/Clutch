import { useState } from "react";
import type { CoachData } from "./coach-engine";
import { progressPoints, type Period } from "./progress";
import type { Translate } from "./data";

export function ProgressChart({ data, mode, peripheral, t }: { data: CoachData; mode: string; peripheral: string; t: Translate }) {
  const [period, setPeriod] = useState<Period>("week");
  const points = progressPoints(data, mode, peripheral, period);
  const max = Math.max(1, ...points.map((point) => point.positive + point.negative));
  return <article className="progress-chart">
    <div className="row"><h3>{t("Histórico de observações", "Observation history")}</h3><label>{t("Período", "Period")} <select value={period} onChange={(event) => setPeriod(event.target.value as Period)}><option value="week">{t("Semanal", "Weekly")}</option><option value="month">{t("Mensal", "Monthly")}</option></select></label></div>
    <p>{t("Contagem de anotações revisadas. Não representa precisão ou desempenho automático no Fortnite.", "Count of reviewed annotations. It does not represent automatic Fortnite accuracy or performance.")}</p>
    {!points.length && <p>{t("Nenhuma partida revisada neste perfil.", "No reviewed matches in this profile.")}</p>}
    {points.map((point) => <div className="progress-row" key={point.start}>
      <span>{new Date(point.start).toLocaleDateString(t("pt-BR", "en-US"))}</span>
      <div className="progress-track" aria-label={t(`${point.positive} acertos e ${point.negative} erros em ${point.matches} partidas`, `${point.positive} positive and ${point.negative} negative observations in ${point.matches} matches`)}>
        <span className="progress-positive" style={{ width: `${100 * point.positive / max}%` }} />
        <span className="progress-negative" style={{ width: `${100 * point.negative / max}%` }} />
      </div>
      <span>{point.positive} + / {point.negative} − · {point.matches} {t("partidas", "matches")}</span>
    </div>)}
  </article>;
}
