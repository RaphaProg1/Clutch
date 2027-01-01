import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import {
  LayoutDashboard,
  Film,
  Activity,
  Settings2,
  Info,
  BrainCircuit,
  Crosshair,
  LockKeyhole,
  Globe2,
  UserRound,
  Clock3,
  HardDrive,
  ScanLine,
  Video,
  CircleDot,
  SlidersHorizontal,
  Pause,
  Play,
  Square,
  X,
  ShieldCheck,
  Monitor,
  ChevronDown,
  Keyboard,
  Trash2,
} from "lucide-react";
import {
  encoder,
  labels,
  summary,
  bytes,
  clock,
  type Snapshot,
  type RecordRow,
  type Translate,
} from "./data";
import {
  Player,
  Library,
  Resources,
  Settings,
  type Sample,
  type Clip,
} from "./panels";
import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "@fontsource/barlow-condensed/latin-800.css";
import "./style.css";
import { Account } from "./account";
import type { User } from "@supabase/supabase-js";
import { Onboarding } from "./onboarding";
import { needsOnboarding } from "./onboarding-policy";
import { listenAuth, supabase } from "./auth";
const Journal = lazy(() => import("./journal").then((module) => ({ default: module.Journal })));
const Loadout = lazy(() => import("./loadout").then((module) => ({ default: module.Loadout })));
const Coach = lazy(() => import("./coach").then((module) => ({ default: module.Coach })));
const Training = lazy(() =>
  import("./training").then((m) => ({ default: m.Training })),
);

function App() {
  const [entry, setEntry] = useState<"loading" | "welcome" | "onboarding" | "ready">("loading");
  const [onboardingUser, setOnboardingUser] = useState<User | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [s, set] = useState<Snapshot>();
  const [rows, list] = useState<RecordRow[]>([]);
  const [page, go] = useState(0);
  const [lang, language] = useState(
    localStorage.getItem("language") ?? "pt-BR",
  );
  const [message, notify] = useState("");
  const [busy, working] = useState(false);
  const [modal, show] = useState(false);
  const [del, confirm] = useState<RecordRow>();
  const [selected, choose] = useState("");
  const [consent, allow] = useState(false);
  const [points, samples] = useState<Sample[]>([]);
  const [clip, watch] = useState<Clip>();
  function enterAccount(user: User) {
    setAuthenticated(true);
    localStorage.setItem("clutch-entry", "account");
    if (localStorage.getItem("clutch-recovery") === "1") {
      setEntry("ready");
      go(9);
    } else if (needsOnboarding(user)) {
      setOnboardingUser(user);
      setEntry("onboarding");
    } else {
      setEntry("ready");
      go(0);
    }
  }
  useEffect(() => {
    let active = true;
    supabase.auth.getSession()
      .then(({ data }) => {
        if (!active) return;
        if (data.session) {
          enterAccount(data.session.user);
        } else setEntry(localStorage.getItem("clutch-entry") === "guest" ? "ready" : "welcome");
      })
      .catch(() => {
        if (active) setEntry(localStorage.getItem("clutch-entry") === "guest" ? "ready" : "welcome");
      });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setAuthenticated(!!session));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    let disposed = false;
    let off: (() => void) | undefined;
    listenAuth((code) => {
      notify(code);
      if (code === "auth_ok") {
        void supabase.auth.getSession()
          .then(({ data, error }) => {
            if (error || !data.session) throw error ?? Error("auth_session");
            enterAccount(data.session.user);
          })
          .catch(() => notify("auth_session"));
      }
    })
      .then((fn) => {
        if (disposed) fn();
        else off = fn;
      })
      .catch(() => notify("auth_callback"));
    return () => {
      disposed = true;
      off?.();
    };
  }, []);
  const last = useRef(-1);
  const dialog = useRef<HTMLDialogElement>(null);
  const t: Translate = (pt, en) => (lang === "pt-BR" ? pt : en);
  const strings = labels(t);
  async function refresh() {
    const next = await invoke<Snapshot>("snapshot");
    set(next);
    if (next.notice) notify(next.notice);
    if (next.memory && next.cpu != null) {
      const v = {
        time: Date.now(),
        cpu: next.cpu,
        ram: (100 * next.memory[0]) / next.memory[1],
      };
      samples((p) => [...p.slice(-59), v]);
    }
    if (last.current !== next.version) {
      const data = await invoke<RecordRow[]>("history");
      list(data);
      last.current = next.version;
    }
  }
  useEffect(() => {
    let timer: number,
      stop = false;
    async function poll() {
      try {
        await refresh();
      } catch {
        notify("database");
      } finally {
        if (!stop) timer = window.setTimeout(poll, 1500);
      }
    }
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("language", lang);
  }, [lang]);
  useEffect(() => {
    if (modal || del) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal, del]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(""), 7500);
    return () => clearTimeout(timer);
  }, [message]);
  const opened = rows.find((r) => r.id === clip?.id);
  useEffect(() => {
    if (clip && opened?.status === "ready") {
      invoke<Clip>("video", { id: clip.id })
        .then((v) => watch({ ...v, id: clip.id }))
        .catch(() => notify("missing"));
    }
  }, [clip?.id, opened?.status]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    working(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      notify(String(e));
    } finally {
      working(false);
    }
  }
  useEffect(() => {
    if (
      selected &&
      !s?.game.windows.some((w) => [w.pid, w.hwnd].join("-") === selected)
    ) {
      allow(false);
      choose("");
    }
  }, [s, selected]);
  if (entry === "loading") return <div className="loading">CLUTCH · {t("Carregando perfil…", "Loading profile…")}</div>;
  if (entry === "welcome") return (
    <div className="welcome-screen">
      {message && <div className="welcome-alert" role="alert">{strings[message] ?? t("Não foi possível concluir a operação.", "Could not complete the operation.")}</div>}
      <div className="welcome-copy"><div className="welcome-mark">CLUTCH<span>.</span></div><p>Play. Analyze. Improve. Repeat.</p><h1>{t("Seu próximo nível começa aqui.", "Your next level starts here.")}</h1><p>{t("Capture suas partidas, revise evidências e acompanhe sua evolução. Seus dados locais permanecem no seu computador.", "Record matches, review evidence and track your progress. Local data stays on your computer.")}</p></div>
      <Account t={t} welcome onAuthenticated={enterAccount} onGuest={() => { localStorage.setItem("clutch-entry", "guest"); setEntry("ready"); go(0); }} />
      <label className="welcome-language">Idioma / Language <select value={lang} onChange={(e) => language(e.target.value)}><option value="pt-BR">Português</option><option value="en">English</option></select></label>
    </div>
  );
  if (entry === "onboarding" && onboardingUser) return (
    <Onboarding user={onboardingUser} t={t} onComplete={() => { setOnboardingUser(null); setEntry("ready"); go(0); }} />
  );
  if (!s)
    return (
      <div className="loading">CLUTCH {message ? strings[message] : "…"}</div>
    );
  const nav = [
    t("Visão geral", "Overview"),
    t("Gravações", "Recordings"),
    t("Desempenho", "Performance"),
    t("Configurações", "Settings"),
    t("Sobre", "About"),
    t("Partidas e perfil", "Matches and profile"),
    t("Treinamento 3D", "3D training"),
    "Sensitivity Lab",
    "AI Coach",
    t("Conta", "Account"),
  ];
  function move(n: number) {
    watch(undefined);
    go(n);
    document.querySelector("main")?.scrollTo(0, 0);
  }
  const item = (n: number) => {
    const Icon = [
      LayoutDashboard,
      Film,
      Activity,
      Settings2,
      Info,
      BrainCircuit,
      Crosshair,
      SlidersHorizontal,
      BrainCircuit,
      UserRound,
    ][n];
    return (
      <button
        key={n}
        onClick={() => move(n)}
        className={page === n ? "active" : ""}
      >
        <Icon />
        {nav[n]}
      </button>
    );
  };
  const { active, paused, game, config: c } = s;
  const target = game.windows.find(
    (w) => [w.pid, w.hwnd].join("-") === selected,
  );
  const rec = !!active || paused;
  const stat = summary(rows);
  const status = active
    ? t("Gravando", "Recording")
    : paused
      ? t("Em pausa", "Paused")
      : game.windows.length
        ? t("Jogo detectado", "Game detected")
        : game.running
          ? t("Aguardando janela", "Waiting for window")
          : t("Aguardando jogo", "Waiting for game");
  const control = (action: string) =>
    run(async () => {
      await invoke("control", { action, consent, target: target ?? null });
      show(false);
      allow(false);
    });
  const controls = (
    <>
      {rec ? (
        <>
          <button
            disabled={busy}
            onClick={() => control(paused ? "resume" : "pause")}
          >
            {paused ? <Play /> : <Pause />}
            {paused ? t("Retomar", "Resume") : t("Pausar", "Pause")}
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => control("stop")}
          >
            <Square fill="currentColor" />
            {t("Encerrar", "Stop")}
          </button>
        </>
      ) : (
        <>
          <button
            className="primary"
            disabled={busy}
            onClick={() => {
              choose("");
              allow(false);
              show(true);
            }}
          >
            <CircleDot />
            {t("Preparar gravação", "Set up recording")}
          </button>
          <button className="icon tune" title={nav[3]} onClick={() => move(3)}>
            <SlidersHorizontal />
          </button>
        </>
      )}
    </>
  );
  const library = {
    t,
    open: (r: RecordRow) =>
      run(async () => {
        const v = await invoke<Clip>("video", { id: r.id });
        move(1);
        watch({ ...v, id: r.id });
      }),
    remove: confirm,
  };
  const stats = [
    [Video, t("Sessões", "Sessions"), stat.sessions],
    [Clock3, t("Tempo gravado", "Recorded time"), clock(stat.duration)],
    [ScanLine, t("Eventos visuais", "Visual events"), stat.events],
    [
      HardDrive,
      t("Espaço usado", "Storage used"),
      bytes(stat.storage + (active?.bytes ?? 0)),
    ],
  ] as const;
  const close = () => {
    show(false);
    confirm(undefined);
    allow(false);
  };
  const toast = message && (
    <div role="status" className="toast">
      {strings[message] ?? message}
      <button className="icon" onClick={() => notify("")}>
        <X />
      </button>
    </div>
  );
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <svg viewBox="0 0 90 70">
            <path
              fill="currentColor"
              d="M26 1H87L73 20H37L23 49H67L54 68H11L1 52ZM40 28H71L58 42H33Z"
            />
          </svg>
          CLUTCH
        </div>
        <nav>
          <h4>{t("Principal", "Main")}</h4>
          {[0, 1, 2, 5].map(item)}
          <h4>{t("Treinamento", "Training")}</h4>
          {item(6)}
          {item(7)}
          {item(8)}
          {[[Keyboard, "Keybinds"]].map(([Icon, name]) => (
            <div
              key={String(name)}
              title={t(
                "Indisponível na Alpha 0.1",
                "Unavailable in this version",
              )}
              className="locked"
            >
              <Icon />
              {String(name)}
              <LockKeyhole />
            </div>
          ))}
        </nav>
        <div className="bottom">
          {item(3)}
          {item(4)}
          {item(9)}
          <div className="version">
            <b>EXPERIMENTAL</b>
            <span>v0.2.0-a1</span>
          </div>
        </div>
      </aside>
      <main>
        <div className="wrap">
          <header>
            <h1>{nav[page]}</h1>
            <span className="local">
              <i />
              {t("Modo local", "Local mode")}
            </span>
            <label className="lang">
              <Globe2 />
              {lang === "pt-BR" ? "PT-BR" : "EN"}
              <ChevronDown />
              <select
                aria-label="Idioma / Language"
                value={lang}
                onChange={(e) => language(e.target.value)}
              >
                <option value="pt-BR">Português (BR)</option>
                <option value="en">English</option>
              </select>
            </label>
            <span className="avatar" title={t("Visitante", "Guest")}>
              <UserRound />
            </span>
          </header>
          {!s.checking && !s.encoder && (
            <div className="warning">
              <p>{strings.tools}</p>
              <button
                disabled={busy || s.checking}
                onClick={() =>
                  run(async () => {
                    await invoke("install_media");
                  })
                }
              >
                {t(
                  "Instalar FFmpeg via WinGet (internet, GPLv3)",
                  "Install FFmpeg via WinGet (internet, GPLv3)",
                )}
              </button>
            </div>
          )}
          {page !== 0 && rec && (
            <div className="bar">
              <i />
              {status} {active && clock(active.seconds * 1000)}
              {controls}
            </div>
          )}
          {page === 8 &&
            (s.game.running ? (
              <p>
                {t(
                  "Feche o Fortnite para consultar o treinador.",
                  "Close Fortnite to consult the coach.",
                )}
              </p>
            ) : (
              <Suspense fallback={<p>{t("Carregando treinador…", "Loading coach…")}</p>}><Coach t={t} /></Suspense>
            ))}
          {page === 9 && (authenticated ? <Account t={t} /> : <section className="panel options"><h2>{t("Modo visitante", "Guest mode")}</h2><p>{t("As gravações e análises locais funcionam sem conta.", "Local recordings and analysis work without an account.")}</p><button className="primary" onClick={() => setEntry("welcome")}>{t("Entrar ou criar conta", "Sign in or create account")}</button></section>)}
          {page === 7 && <Suspense fallback={<p>{t("Carregando configurações…", "Loading settings…")}</p>}><Loadout t={t} /></Suspense>}
          {page === 5 && <Suspense fallback={<p>{t("Carregando partidas…", "Loading matches…")}</p>}><Journal rows={rows} t={t} onOpen={library.open} /></Suspense>}
          {page === 6 && (
            <Suspense fallback={<p>…</p>}>
              {s.game.running ? (
                <p>
                  {t(
                    "Feche o Fortnite antes de treinar.",
                    "Close Fortnite before training.",
                  )}
                </p>
              ) : (
                <Training t={t} />
              )}
            </Suspense>
          )}
          {page === 0 && (
            <>
              <section className="hero">
                <div
                  className={
                    "status " +
                    (rec ? "rec" : game.windows.length ? "found" : "")
                  }
                >
                  <i />
                  {status}
                  {active && " · " + clock(active.seconds * 1000)}
                </div>
                <h3>FORTNITE</h3>
                <div className="quality">
                  <Monitor />
                  {c.height}p <em />
                  {c.fps} FPS <em />
                  {c.mbps} Mbps <em />
                  {s.checking ? "…" : encoder(s.encoder)}
                </div>
                <div className="actions">{controls}</div>
              </section>
              <section className="stats">
                {stats.map(([Icon, label, value]) => (
                  <div key={label}>
                    <span>
                      <Icon />
                    </span>
                    <div>
                      <small>{label}</small>
                      <strong>{value}</strong>
                    </div>
                  </div>
                ))}
              </section>
              <div className="grid">
                <Library
                  {...library}
                  rows={rows.slice(0, 3)}
                  more={() => move(1)}
                />
                <Resources {...{ s, t, points }} />
              </div>
            </>
          )}
          {page === 1 &&
            (clip && opened ? (
              <Player
                {...{ clip, t, run, notify }}
                row={opened}
                update={watch}
                close={() => watch(undefined)}
              />
            ) : (
              <>
                <button disabled={busy || game.running || !s.encoder} onClick={() => run(async () => {
                  const imported = await invoke<number | null>("import_recording");
                  if (imported != null) notify(t("Gravação importada. A análise começa com o jogo fechado.", "Recording imported. Analysis starts after the game closes."));
                })}>{t("Importar gravação MP4", "Import MP4 recording")}</button>
                {rows.some((r) => r.status === "pending") && game.running && (
                  <p>
                    {t(
                      "A análise começa quando o Fortnite fechar.",
                      "Analysis starts when Fortnite closes.",
                    )}
                  </p>
                )}
                <Library {...library} rows={rows} />
              </>
            ))}
          {page === 2 && <Resources {...{ s, t, points }} full />}
          {page === 3 && <Settings {...{ s, t, run, busy, notify }} />}
          {page === 4 && (
            <section className="panel options about">
              <h3>CLUTCH</h3>
              <strong>Play. Analyze. Improve. Repeat.</strong>
              <p>
                Alpha 0.1 · MIT ·{" "}
                {t(
                  "Gratuito e de código aberto. Apenas doações voluntárias.",
                  "Free and open source. Voluntary donations only.",
                )}
              </p>
              <h2>
                <ShieldCheck />
                {t("Privacidade", "Privacy")}
              </h2>
              <p>
                {t(
                  "Captura manual da janela selecionada, sem áudio, teclado ou envio de dados. Vídeos e metadados ficam neste computador. Não há confirmação de aprovação pela Epic Games.",
                  "Manual capture of the selected window, without audio, keystrokes or uploads. Videos and metadata stay on this PC. Epic Games approval has not been confirmed.",
                )}
              </p>
              <h2>{t("Ainda indisponíveis", "Not available yet")}</h2>
              <p>
                {t(
                  "Reconhecimento confiável de HUD e combate, análises automáticas detalhadas, treino de construção, recomendações validadas de sensibilidade, equipes e rankings verificados.",
                  "Reliable HUD and combat recognition, detailed automatic analysis, building practice, validated sensitivity advice, teams and verified leaderboards.",
                )}
              </p>
              <p>
                {t("Diagnóstico local", "Local diagnostics")} ·
                %LOCALAPPDATA%\app.clutchcoach.desktop\diagnostic.log
              </p>
            </section>
          )}
        </div>
      </main>
      <dialog ref={dialog} onCancel={close}>
        <div className="row">
          <h2>
            {del
              ? t("Excluir gravação", "Delete recording")
              : t("Preparar gravação", "Set up recording")}
          </h2>
          <button className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {del ? (
          <>
            <p>
              {t(
                "Excluir permanentemente o vídeo e os eventos da gravação",
                "Permanently delete video and events for recording",
              )}{" "}
              #{del.id}?
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await invoke("remove", { id: del.id });
                  close();
                })
              }
            >
              <Trash2 />
              {t("Excluir", "Delete")}
            </button>
          </>
        ) : (
          <>
            <p>
              {t(
                "Apenas a janela do Fortnite será gravada. Sem áudio. A análise local começa após fechar o jogo.",
                "Only the Fortnite window will be recorded. No audio. Local analysis starts after the game closes.",
              )}
            </p>
            {game.windows.length ? (
              <select
                value={selected}
                onChange={(e) => {
                  choose(e.target.value);
                  allow(false);
                }}
              >
                <option value="">
                  {t("Selecione a janela", "Select window")}
                </option>
                {game.windows.map((w) => (
                  <option key={w.hwnd} value={[w.pid, w.hwnd].join("-")}>
                    Fortnite · PID {w.pid} · HWND {w.hwnd}
                  </option>
                ))}
              </select>
            ) : (
              <div className="hint">
                <Monitor />
                {t(
                  "Abra ou restaure o Fortnite para selecionar a janela.",
                  "Open or restore Fortnite to select the window.",
                )}
              </div>
            )}
            <p>
              {c.height}p · {c.fps} FPS · {c.mbps} Mbps · {encoder(s.encoder)}
            </p>
            <p className="path">{c.folder}</p>
            <p>
              {t(
                "Sem aprovação oficial da Epic. Evite gravar telas com dados privados.",
                "No official Epic approval. Avoid recording screens with private data.",
              )}
            </p>
            <label className="check">
              <input
                type="checkbox"
                checked={consent}
                disabled={!target}
                onChange={(e) => allow(e.target.checked)}
              />
              {t(
                "Autorizo esta gravação e a análise local.",
                "I authorize this recording and local analysis.",
              )}
            </label>
            <button
              className="primary"
              disabled={
                busy || !consent || !target || !s.encoder || !!s.scanning
              }
              onClick={() => control("start")}
            >
              <CircleDot />
              {t("Iniciar gravação", "Start recording")}
            </button>
          </>
        )}
        {(modal || del) && toast}
      </dialog>
      {!modal && !del && toast}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
