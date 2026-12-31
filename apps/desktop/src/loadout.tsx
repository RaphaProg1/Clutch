import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Translate } from "./data";
import { comparePractice, type PracticeResult } from "./loadout-compare";
type Setup = {
  horizontal: number;
  vertical: number;
  ads: number;
  build: number;
  edit: number;
  dpi: number;
  deadzone: number;
  curve: string;
  binds: string;
};
const defaults: Setup = {
  horizontal: 5,
  vertical: 5,
  ads: 50,
  build: 1,
  edit: 1,
  dpi: 800,
  deadzone: 10,
  curve: "linear",
  binds: "",
};
export function Loadout({ t }: { t: Translate }) {
  const [value, set] = useState(defaults),
    [peripheral, input] = useState("mouse"),
    [saved, history] = useState<
      { id: number; date: number; peripheral: string; value: string }[]
    >([]),
    [practice, setPractice] = useState<PracticeResult[]>([]),
    [error, err] = useState("");
  async function refresh() {
    const [loadouts, results] = await Promise.all([
      invoke<{ id: number; date: number; peripheral: string; value: string }[]>("loadout_history"),
      invoke<PracticeResult[]>("practice_history"),
    ]);
    history(loadouts);
    setPractice(results);
  }
  useEffect(() => {
    refresh().catch((e) => err(String(e)));
  }, []);
  const names: Record<keyof Setup, string> = {
    horizontal: t("Horizontal (%)", "Horizontal (%)"),
    vertical: t("Vertical (%)", "Vertical (%)"),
    ads: "ADS (%)",
    build: t("Multiplicador de construção", "Building multiplier"),
    edit: t("Multiplicador de edição", "Editing multiplier"),
    dpi: "DPI",
    deadzone: "Deadzone (%)",
    curve: t("Curva", "Curve"),
    binds: t("Botões e observações", "Bindings and notes"),
  };
  return (
    <section className="panel options">
      <h2>Sensitivity Lab</h2>
      <p>
        {t(
          "Registre configurações para comparação manual. Nenhuma alteração é aplicada ao Fortnite. As escalas do treino 3D são independentes.",
          "Record settings for manual comparison. No changes are applied to Fortnite. The 3D exercise uses independent scales.",
        )}
      </p>
      <select value={peripheral} onChange={(e) => input(e.target.value)}>
        <option value="mouse">Mouse</option>
        <option value="controller">{t("Controle", "Controller")}</option>
      </select>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          invoke("save_loadout", { peripheral, value: JSON.stringify(value) })
            .then(() => refresh())
            .catch((e) => err(String(e)));
        }}
      >
        <fieldset>
          {(Object.keys(defaults) as (keyof Setup)[]).map((key) => (
            <label key={key}>
              {names[key]}
              {key === "curve" ? (
                <select
                  value={value[key]}
                  onChange={(e) => set({ ...value, [key]: e.target.value })}
                >
                  <option>linear</option>
                  <option>exponential</option>
                </select>
              ) : key === "binds" ? (
                <input
                  maxLength={1000}
                  value={value[key]}
                  onChange={(e) => set({ ...value, [key]: e.target.value })}
                />
              ) : (
                <input
                  required
                  type="number"
                  min="0"
                  max={
                    key === "dpi"
                      ? 100000
                      : key === "build" || key === "edit"
                        ? 10
                        : 100
                  }
                  step={key === "dpi" ? 1 : 0.01}
                  value={value[key]}
                  onChange={(e) => set({ ...value, [key]: +e.target.value })}
                />
              )}
            </label>
          ))}
          <button className="primary">
            {t("Registrar configuração", "Record settings")}
          </button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      <h2>{t("Histórico", "History")}</h2>
      {saved.map((s) => {
        const next = Math.min(Infinity, ...saved.filter((other) => other.peripheral === s.peripheral && other.date > s.date).map((other) => other.date));
        const comparisons = comparePractice(practice, s.date, next, s.peripheral);
        return (
        <div key={s.id} className="detail">
          <p>
            {new Date(s.date).toLocaleString()} · {s.peripheral}
          </p>
          <pre style={{ whiteSpace: "pre-wrap" }}>
            {JSON.stringify(JSON.parse(s.value), null, 2)}
          </pre>
          {comparisons.map((comparison) => (
            <p key={`${comparison.mode}-${comparison.seconds}`}>
              {comparison.mode} · {comparison.seconds}s · {t("treino antes", "practice before")} {comparison.before.toFixed(1)}% ({comparison.beforeCount}) → {t("depois", "after")} {comparison.after.toFixed(1)}% ({comparison.afterCount})
            </p>
          ))}
          {!comparisons.length && <p>{t("Ainda não há três sessões comparáveis antes e depois desta configuração.", "There are not yet three comparable sessions before and after this setting.")}</p>}
          <p>{t("Comparação descritiva do treino local em até 14 dias, com pelo menos três sessões de cada lado. Não atribui a mudança de desempenho à configuração nem mede o Fortnite.", "Descriptive comparison of local practice within 14 days, with at least three sessions on each side. It does not attribute performance changes to settings or measure Fortnite.")}</p>
          <button
            onClick={() => {
              set(JSON.parse(s.value));
              input(s.peripheral);
            }}
          >
            {t("Carregar no formulário", "Load into form")}
          </button>
          <button onClick={() => { if (!window.confirm(t("Excluir esta configuração registrada?", "Delete this recorded setting?"))) return; void invoke("delete_loadout", { id: s.id }).then(refresh).catch((failure) => err(String(failure))); }}>{t("Excluir", "Delete")}</button>
        </div>
      );})}
    </section>
  );
}
