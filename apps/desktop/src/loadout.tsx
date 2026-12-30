import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Translate } from "./data";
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
    [error, err] = useState("");
  async function refresh() {
    history(await invoke("loadout_history"));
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
      {saved.map((s) => (
        <div key={s.id} className="detail">
          <p>
            {new Date(s.date).toLocaleString()} · {s.peripheral}
          </p>
          <pre style={{ whiteSpace: "pre-wrap" }}>
            {JSON.stringify(JSON.parse(s.value), null, 2)}
          </pre>
          <button
            onClick={() => {
              set(JSON.parse(s.value));
              input(s.peripheral);
            }}
          >
            {t("Carregar no formulário", "Load into form")}
          </button>
        </div>
      ))}
    </section>
  );
}
