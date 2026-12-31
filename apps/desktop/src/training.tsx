import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { invoke } from "@tauri-apps/api/core";
import type { Translate } from "./data";
import { adaptRadius, nextSwitchSide, recoilStep, targetRadius, type Drill } from "./training-logic";
type Result = {
  id: number;
  date: number;
  mode: string;
  peripheral: string;
  hits: number;
  shots: number;
  elapsed: number;
  settings: string;
};
type Challenge = { id: number; mode: string; peripheral: string; category: string; drill: Drill; target: number; completed: number | null; completed_practice: number | null };
function reactionMean(settings: string): number | null {
  try {
    const value = JSON.parse(settings).reaction_mean_ms;
    return Number.isFinite(value) && value >= 0 && value <= 30000
      ? value
      : null;
  } catch {
    return null;
  }
}
function waypoints(settings: string): number {
  try { const n = JSON.parse(settings).waypoints; return Number.isInteger(n) && n >= 0 ? n : 0; } catch { return 0; }
}
export function Training({ t }: { t: Translate }) {
  const host = useRef<HTMLDivElement>(null);
  const [active, start] = useState(false),
    [mode, setMode] = useState<Drill>("flick"),
    [peripheral, setInput] = useState("mouse"),
    [sensitivity, sens] = useState(1),
    [deadzone, dead] = useState(0.15),
    [duration, setDuration] = useState(30),
    [seconds, remaining] = useState(30),
    [hits, hit] = useState(0),
    [shots, shot] = useState(0),
    [error, err] = useState("");
  const [records, history] = useState<Result[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  async function refresh() {
    history(await invoke("practice_history"));
    setChallenges(await invoke("challenge_history"));
  }
  useEffect(() => {
    refresh().catch((e) => err(String(e)));
  }, []);
  const comparable = records.find((r) => r.mode === mode && r.peripheral === peripheral && (r.shots > 0 || mode === "movement") && Math.abs(r.elapsed - duration * 1000) <= 5000);
  const previousAccuracy = comparable && mode !== "movement" ? Math.round(100 * comparable.hits / comparable.shots) : null;
  const challengeAccuracy = previousAccuracy === null ? null : Math.min(100, previousAccuracy + 5);
  useEffect(() => {
    if (!active || !host.current) return;
    const box = host.current;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      err(t("WebGL indisponível", "WebGL unavailable"));
      start(false);
      return;
    }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#141820");
    scene.fog = new THREE.Fog("#141820", 18, 65);
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
    camera.position.set(0, 1.6, 6);
    camera.rotation.order = "YXZ";
    const floor = new THREE.GridHelper(60, 60, 0x66454b, 0x353843);
    scene.add(floor);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x555577, 2));
    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(3, 8, 4);
    scene.add(light);
    const target = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xff343e, roughness: 0.45 }),
    );
    scene.add(target);
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(35, 10, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x252b36 }),
    );
    wall.position.set(0, 4, -14);
    scene.add(wall);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    box.appendChild(renderer.domElement);
    const resize = new ResizeObserver(() => {
      const w = box.clientWidth,
        h = box.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    resize.observe(box);
    let frame = 0,
      count = 0,
      total = 0,
      finished = false,
      last = performance.now(),
      elapsed = 0,
      trigger = false,
      nextVisible = 0,
      visibleAt = 0,
      reactionTotal = 0,
      reactionCount = 0,
      trackingMs = 0,
      radius = targetRadius(mode),
      recentHits = 0,
      recentAttempts = 0,
      switchSide = 1;
    const started = last;
    const keys = new Set<string>();
    const relocate = () => {
      if (mode === "switch") switchSide = nextSwitchSide(switchSide);
      if (mode === "movement") {
        for (let attempt = 0; attempt < 8; attempt++) {
          target.position.set((Math.random() - 0.5) * 16, 0.7, 1 + Math.random() * 8);
          if (Math.hypot(target.position.x - camera.position.x, target.position.z - camera.position.z) >= 2.5) break;
        }
        target.scale.setScalar(1.4);
      } else {
        target.position.set(
          mode === "switch" ? switchSide * (3 + Math.random() * 2) : (Math.random() - 0.5) * 12,
          1 + Math.random() * 4,
          -4 - Math.random() * 6,
        );
        target.scale.setScalar(radius / 0.4);
      }
      target.visible = mode !== "reflex";
      visibleAt = 0;
      nextVisible = elapsed + 500 + Math.random() * 1500;
    };
    relocate();
    const ray = new THREE.Raycaster(),
      center = new THREE.Vector2();
    const fire = () => {
      if (finished || mode === "tracking" || mode === "movement") return;
      total++;
      recentAttempts++;
      ray.setFromCamera(center, camera);
      const landed = !!(target.visible && ray.intersectObject(target).length);
      if (landed) {
        count++;
        recentHits++;
        if (mode === "reflex" && visibleAt > 0) {
          reactionTotal += performance.now() - visibleAt;
          reactionCount++;
        }
        if (mode !== "recoil") relocate();
      }
      if (mode === "recoil") {
        const [pitch, yaw] = recoilStep(total);
        camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x + pitch, -1.3, 1.3);
        camera.rotation.y += yaw;
      }
      if (recentAttempts >= 10) {
        radius = adaptRadius(radius, recentHits, recentAttempts);
        target.scale.setScalar(radius / 0.4);
        recentHits = 0;
        recentAttempts = 0;
      }
      hit(count);
      shot(total);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        start(false);
        return;
      }
      keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const look = (e: MouseEvent) => {
      if (document.pointerLockElement === renderer.domElement) {
        camera.rotation.y -= e.movementX * 0.002 * sensitivity;
        camera.rotation.x = THREE.MathUtils.clamp(
          camera.rotation.x - e.movementY * 0.002 * sensitivity,
          -1.3,
          1.3,
        );
      }
    };
    const click = () => {
      if (
        peripheral === "mouse" &&
        document.pointerLockElement !== renderer.domElement
      ) {
        renderer.domElement.requestPointerLock();
        return;
      }
      fire();
    };
    const blur = () => {
      keys.clear();
      start(false);
    };
    renderer.domElement.addEventListener("mousedown", click);
    window.addEventListener("mousemove", look);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    async function finish() {
      finished = true;
      start(false);
      try {
        await invoke("save_practice", {
          data: {
            mode,
            peripheral,
            hits: mode === "movement" ? 0 : count,
            shots: total,
            elapsed_ms: Math.round(elapsed),
            settings: JSON.stringify({
              sensitivity,
              deadzone,
              duration_seconds: duration,
              target_radius_end: radius,
              metric: mode === "tracking" ? "center_on_target_samples_50ms" : mode === "movement" ? "waypoints_reached" : "hits_per_shot",
              ...(mode === "movement" ? { waypoints: count } : {}),
              ...(mode === "reflex" && reactionCount > 0
                ? { reaction_mean_ms: Math.round(reactionTotal / reactionCount), reaction_count: reactionCount }
                : {}),
            }),
          },
        });
        await refresh();
      } catch (e) {
        err(String(e));
      }
    }
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      elapsed = now - started;
      remaining(Math.max(0, duration - Math.floor(elapsed / 1000)));
      const pad =
        peripheral === "controller"
          ? Array.from(navigator.getGamepads()).find((p) => p?.connected)
          : null;
      const axis = (n: number) => {
        const v = pad?.axes[n] ?? 0;
        return Math.abs(v) <= deadzone
          ? 0
          : (Math.sign(v) * (Math.abs(v) - deadzone)) / (1 - deadzone);
      };
      if (pad) {
        camera.rotation.y -= axis(2) * dt * 2 * sensitivity;
        camera.rotation.x = THREE.MathUtils.clamp(
          camera.rotation.x - axis(3) * dt * 2 * sensitivity,
          -1.3,
          1.3,
        );
        const b = pad.buttons[7]?.pressed ?? false;
        if (b && !trigger) fire();
        trigger = b;
      }
      camera.translateX(
        ((keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) + axis(0)) *
          dt *
          3,
      );
      camera.translateZ(
        ((keys.has("KeyS") ? 1 : 0) - (keys.has("KeyW") ? 1 : 0) + axis(1)) *
          dt *
          3,
      );
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, -10, 10);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, 0, 10);
      camera.position.y = 1.6;
      if (mode === "movement" && Math.hypot(camera.position.x - target.position.x, camera.position.z - target.position.z) < 1) {
        count++;
        hit(count);
        relocate();
      }
      if (mode === "tracking" || mode === "moving") {
        target.position.set(
          Math.sin(elapsed / 900) * 5,
          2.5 + Math.sin(elapsed / 1400),
          -7,
        );
      }
      if (mode === "tracking") {
        trackingMs += dt * 1000;
        while (trackingMs >= 50) {
          trackingMs -= 50;
          ray.setFromCamera(center, camera);
          total++;
          recentAttempts++;
          if (ray.intersectObject(target).length) {
            count++;
            recentHits++;
          }
          if (recentAttempts >= 100) {
            radius = adaptRadius(radius, recentHits, recentAttempts);
            target.scale.setScalar(radius / 0.4);
            recentHits = 0;
            recentAttempts = 0;
          }
        }
        hit(count);
        shot(total);
      }
      if (mode === "reflex" && !target.visible && elapsed >= nextVisible) {
        target.visible = true;
        visibleAt = performance.now();
      }
      renderer.render(scene, camera);
      if (elapsed >= duration * 1000) {
        void finish();
        return;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      finished = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("mousemove", look);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      if (document.pointerLockElement === renderer.domElement)
        document.exitPointerLock();
      renderer.domElement.remove();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (o.material instanceof THREE.Material) o.material.dispose();
        }
      });
      renderer.dispose();
    };
  }, [active]);
  return (
    <section className="panel options">
      <h2>{t("Treinamento 3D", "3D training")}</h2>
      <p>
        {t(
          "Clique na arena para capturar o mouse. WASD move, mouse mira e clique dispara. Controle usa os dois analógicos e RT. Esc cancela sem salvar. A sensibilidade é uma escala local, ainda sem equivalência validada ao Fortnite.",
          "Click the arena to capture mouse. WASD moves, mouse aims and click shoots. Controller uses both sticks and RT. Esc cancels without saving. Sensitivity is a local scale, without validated Fortnite equivalence.",
        )}
      </p>
      <fieldset disabled={active}>
        <label>
          {t("Exercício", "Exercise")}
          <select value={mode} onChange={(e) => setMode(e.target.value as Drill)}>
            <option value="flick">Flick</option>
            <option value="tracking">Tracking</option>
            <option value="reflex">{t("Reação", "Reaction")}</option>
            <option value="precision">{t("Precisão", "Precision")}</option>
            <option value="switch">{t("Troca de alvos", "Target switching")}</option>
            <option value="moving">{t("Alvo móvel", "Moving target")}</option>
            <option value="movement">{t("Deslocamento", "Movement")}</option>
            <option value="recoil">{t("Recuo simulado", "Simulated recoil")}</option>
          </select>
        </label>
        <label>
          {t("Duração", "Duration")}
          <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
            <option value={30}>30 s</option><option value={60}>60 s</option><option value={120}>120 s</option>
          </select>
        </label>
        <label>
          {t("Entrada", "Input")}
          <select value={peripheral} onChange={(e) => setInput(e.target.value)}>
            <option value="mouse">Mouse</option>
            <option value="controller">{t("Controle", "Controller")}</option>
          </select>
        </label>
        <label>
          {t("Sensibilidade local", "Local sensitivity")}
          <input
            type="range"
            min=".1"
            max="3"
            step=".1"
            value={sensitivity}
            onChange={(e) => sens(+e.target.value)}
          />
          {sensitivity}
        </label>
        <label>
          Deadzone
          <input
            type="range"
            min="0"
            max=".5"
            step=".01"
            value={deadzone}
            onChange={(e) => dead(+e.target.value)}
          />
          {deadzone}
        </label>
      </fieldset>
      {mode === "recoil" && <p>{t("O recuo é uma simulação própria do CLUTCH; não reproduz o padrão de nenhuma arma do Fortnite.", "Recoil is a CLUTCH simulation and does not reproduce any Fortnite weapon pattern.")}</p>}
      {mode === "movement" && comparable && <p role="status">{t(`Último exercício: ${waypoints(comparable.settings)} pontos alcançados. Desafio pessoal: ${waypoints(comparable.settings) + 1}.`, `Last exercise: ${waypoints(comparable.settings)} waypoints reached. Personal challenge: ${waypoints(comparable.settings) + 1}.`)}</p>}
      {mode !== "movement" && challengeAccuracy !== null && <p role="status">{t(
        `Seu último resultado neste exercício foi ${previousAccuracy}%. Desafio pessoal: atingir ${challengeAccuracy}% em uma sessão completa.`,
        `Your last result in this exercise was ${previousAccuracy}%. Personal challenge: reach ${challengeAccuracy}% in a complete session.`,
      )}</p>}
      {challenges.length > 0 && <section><h3>{t("Desafios baseados nas partidas revisadas", "Challenges based on reviewed matches")}</h3>{challenges.slice(0,10).map((challenge) => <div className="row" key={challenge.id}><span>{challenge.mode} / {challenge.peripheral} · {challenge.drill} · {challenge.drill === "movement" ? t(`${challenge.target} pontos em pelo menos 30 s`, `${challenge.target} waypoints in at least 30 s`) : t(`${challenge.target}% de acerto em pelo menos 10 tentativas e 30 s`, `${challenge.target}% accuracy in at least 10 attempts and 30 s`)} · {challenge.completed ? t("concluído", "completed") : t("ativo", "active")}</span>{!challenge.completed && <button disabled={active} onClick={() => {setMode(challenge.drill);setInput(challenge.peripheral);setDuration(30);}}>{t("Preparar exercício", "Prepare drill")}</button>}</div>)}</section>}
      <button
        className="primary"
        onClick={() => {
          if (active) {
            start(false);
          } else {
            hit(0);
            shot(0);
            remaining(duration);
            start(true);
          }
        }}
      >
        {active ? t("Cancelar", "Cancel") : t("Iniciar", "Start")}
      </button>
      {active && (
        <>
          <p>
            {seconds}s · {mode === "movement" ? t(`${hits} pontos alcançados`, `${hits} waypoints reached`) : `${hits}/${shots} · ${shots ? Math.round((hits / shots) * 100) : 0}%`}
            {mode === "tracking" && ` · ${t("amostras de 50 ms no alvo", "50 ms samples on target")}`}
          </p>
          <div
            ref={host}
            style={{ height: 380, position: "relative", marginTop: 16 }}
          >
            <span
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                pointerEvents: "none",
                zIndex: 1,
                transform: "translate(-50%,-50%)",
              }}
            >
              +
            </span>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <hr />
      <h2>{t("Histórico de exercícios", "Practice history")}</h2>
      {!records.length && (
        <p>
          {t(
            "Conclua um exercício para registrar seu resultado.",
            "Complete an exercise to record your result.",
          )}
        </p>
      )}
      {records.length > 0 && <p>{t("Tracking mede tempo com a mira sobre o alvo; deslocamento conta pontos alcançados; os demais modos medem acertos por disparo. Compare apenas exercícios iguais.", "Tracking measures time with the crosshair on target; movement counts reached waypoints; other modes measure hits per shot. Compare the same exercises only.")}</p>}
      {records.map((r) => (
        <div key={r.id} className="row"><p>
          {new Date(r.date).toLocaleString()} · {r.mode} · {r.peripheral} ·{" "}
          {r.mode === "movement" ? t(`${waypoints(r.settings)} pontos`, `${waypoints(r.settings)} waypoints`) : `${r.hits}/${r.shots} · ${r.shots ? Math.round((r.hits / r.shots) * 100) : 0}%`} ·{" "}
          {(r.elapsed / 1000).toFixed(1)}s
          {r.mode === "reflex" && reactionMean(r.settings) !== null &&
            ` · ${reactionMean(r.settings)} ms ${t("reação média", "mean reaction")}`}
        </p><button onClick={() => { if (!window.confirm(t("Excluir este resultado de treino?", "Delete this practice result?"))) return; void invoke("delete_practice", { id: r.id }).then(refresh).catch((failure) => err(String(failure))); }}>{t("Excluir", "Delete")}</button></div>
      ))}
    </section>
  );
}
