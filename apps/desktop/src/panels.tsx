import { useEffect, useRef, useState } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import {
  Check,
  ChevronRight,
  FolderOpen,
  HardDrive,
  Play,
  Video,
  X,
  Trash2,
  Film,
  ArrowLeft,
  Download,
} from "lucide-react";
import {
  bytes,
  clock,
  encoder,
  labels,
  type RecordRow,
  type Config,
  type Snapshot,
  type Translate,
  type Signal,
} from "./data";
export type Run = (fn: () => Promise<void>) => void;
export type Props = {
  s: Snapshot;
  t: Translate;
  run: Run;
  busy: boolean;
  notify: (m: string) => void;
};
export type Sample = { time: number; cpu: number; ram: number };
export function Resources({
  s,
  t,
  points,
  full = false,
}: {
  s: Snapshot;
  t: Translate;
  points: Sample[];
  full?: boolean;
}) {
  const [hover, setHover] = useState<number>();
  const val = hover == null ? undefined : points[hover];
  const line = (k: "cpu" | "ram") =>
    points
      .map((p, i) => (60 - points.length + i) * 10 + "," + (100 - p[k]))
      .join(" ");
  const mem = s.memory ? (100 * s.memory[0]) / s.memory[1] : null;
  const percent = (n: number | null) => (n == null ? "—" : Math.round(n) + "%");
  return (
    <section className={"panel resources " + (full ? "full" : "")}>
      <div className="row">
        <h2>{t("Sistema", "System")}</h2>
        <span className="live">
          <i />
          {t("Ao vivo", "Live")}
        </span>
      </div>
      <div className="metrics">
        <span>
          <b className="red" />
          CPU <strong>{percent(val?.cpu ?? s.cpu)}</strong>
        </span>
        <span>
          <b />
          RAM <strong>{percent(val?.ram ?? mem)}</strong>
        </span>
        {val && <time>{new Date(val.time).toLocaleTimeString()}</time>}
      </div>
      <svg
        className="chart"
        viewBox="0 0 590 100"
        preserveAspectRatio="none"
        onPointerLeave={() => setHover(undefined)}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setHover(
            Math.round(((e.clientX - rect.left) / rect.width) * 59) -
              (60 - points.length),
          );
        }}
      >
        {[0, 25, 50, 75, 100].map((n) => (
          <line
            key={n}
            x1="0"
            x2="590"
            y1={n}
            y2={n}
            stroke="#303239"
            strokeDasharray="4 4"
          />
        ))}
        {(["ram", "cpu"] as const).map((k) => (
          <polyline
            key={k}
            points={line(k)}
            stroke={k === "cpu" ? "#ff434b" : "#b5bcc9"}
            strokeWidth="2"
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {val && (
          <line
            x1={(60 - points.length + hover!) * 10}
            x2={(60 - points.length + hover!) * 10}
            y1="0"
            y2="100"
            stroke="#fff"
          />
        )}
      </svg>
      <div className="row dim">
        <span>
          {points.length
            ? Math.round((points.at(-1)!.time - points[0].time) / 1000)
            : 0}{" "}
          s
        </span>
        {t("Agora", "Now")}
      </div>
      <div className="disk">
        <div className="row">
          <span>
            <HardDrive />
            {t("Disco", "Disk")} {s.config.folder.slice(0, 2)}
          </span>
          <strong>
            {s.disk ? bytes(s.disk[0]) + " " + t("livres", "free") : "—"}
          </strong>
        </div>
        {s.disk && <progress max={s.disk[1]} value={s.disk[1] - s.disk[0]} />}
      </div>
      {full && (
        <div className="detail">
          <p>
            RAM ·{" "}
            {s.memory ? bytes(s.memory[0]) + " / " + bytes(s.memory[1]) : "—"}
          </p>
          <p>H.264 · {encoder(s.encoder)}</p>
          <p>
            {t(
              "Uso total do computador. FPS do jogo e uso da GPU indisponíveis na Alpha 0.1.",
              "Total system usage. Game FPS and GPU usage unavailable in Alpha 0.1.",
            )}
          </p>
        </div>
      )}
    </section>
  );
}
export function Settings({ s, t, busy, run, notify }: Props) {
  const [c, set] = useState<Config>(s.config);
  const locked = busy || !!s.active || s.paused;
  const select = (key: "height" | "fps", values: number[]) => (
    <select
      value={c[key]}
      onChange={(e) => set({ ...c, [key]: +e.target.value })}
    >
      {values.map((n) => (
        <option key={n} value={n}>
          {n}
          {key === "height" ? "p" : " FPS"}
        </option>
      ))}
    </select>
  );
  return (
    <section className="panel options">
      <button
        disabled={busy}
        onClick={() =>
          run(async () => {
            if (await invoke("backup"))
              notify(
                t(
                  "Backup salvo. Inclui partidas, evidências e treinos; vídeos permanecem na pasta original.",
                  "Backup saved. Matches, evidence and exercises included; videos stay in their original folder.",
                ),
              );
          })
        }
      >
        {t("Backup completo do banco", "Full database backup")}
      </button>
      <h2>{t("Configurações de gravação", "Recording settings")}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await invoke("save", { config: c });
            notify(t("Configurações salvas.", "Settings saved."));
          });
        }}
      >
        <fieldset disabled={locked}>
          <label>
            {t("Resolução", "Resolution")}
            {select("height", [720, 1080, 1440])}
          </label>
          <label>
            {t("Quadros por segundo", "Frame rate")}
            {select("fps", [30, 60])}
          </label>
          <label>
            Bitrate (Mbps)
            <input
              type="number"
              min="2"
              max="50"
              required
              value={c.mbps || ""}
              onChange={(e) => set({ ...c, mbps: +e.target.value })}
            />
          </label>
          <label>
            {t("Limite total (GB)", "Total limit (GB)")}
            <input
              type="number"
              min="1"
              max="5000"
              required
              value={c.quota || ""}
              onChange={(e) => set({ ...c, quota: +e.target.value })}
            />
          </label>
          <label>
            {t("Codificador", "Encoder")}
            <select
              value={+c.cpu}
              onChange={(e) => set({ ...c, cpu: !!+e.target.value })}
            >
              <option value={0}>{t("Automático", "Automatic")}</option>
              <option value={1}>CPU · x264</option>
            </select>
          </label>
          <label>
            {t("Modo de captura", "Capture mode")}
            <span className="readonly">
              {t("Vídeo completo • sem áudio", "Full video • no audio")}
            </span>
          </label>
          <button className="primary">
            <Check />
            {t("Salvar alterações", "Save changes")}
          </button>
        </fieldset>
      </form>
      <hr />
      <h2>{t("Armazenamento local", "Local storage")}</h2>
      <p className="path">{s.config.folder}</p>
      <button
        disabled={locked}
        onClick={() =>
          run(async () => {
            if (await invoke("folder"))
              notify(t("Pasta atualizada.", "Folder updated."));
          })
        }
      >
        <FolderOpen />
        {t("Alterar pasta agora", "Change folder now")}
      </button>
      <p>
        {t(
          "O CLUTCH interrompe a captura com 1 GB livre ou ao atingir o limite. Nenhum vídeo é excluído automaticamente.",
          "Capture stops at 1 GB free or at the quota. Videos are never automatically deleted.",
        )}
      </p>
      <button
        disabled={busy}
        onClick={() =>
          run(async () => {
            if (await invoke("export_data"))
              notify(t("Histórico exportado.", "History exported."));
          })
        }
      >
        <Download />
        {t("Exportar histórico em JSON", "Export history as JSON")}
      </button>
    </section>
  );
}
export type Clip = { path: string; events: Signal[]; id: number };
export function Library({
  rows,
  t,
  open,
  more,
  remove,
}: {
  rows: RecordRow[];
  t: Translate;
  open: (r: RecordRow) => void;
  more?: () => void;
  remove: (r: RecordRow) => void;
}) {
  return (
    <section className="panel library">
      <div className="row">
        <h2>
          {more
            ? t("Gravações recentes", "Recent recordings")
            : t("Todas as gravações", "All recordings")}
        </h2>
        {more && (
          <button className="link" onClick={more}>
            {t("Ver todas", "View all")} <ChevronRight />
          </button>
        )}
      </div>
      {!rows.length ? (
        <div className="empty">
          <div className="emptyicon">
            <Video size={36} strokeWidth={1.5} />
          </div>
          <strong>{t("Nenhuma gravação ainda", "No recordings yet")}</strong>
          <p>
            {t(
              "Suas sessões de Fortnite aparecerão aqui.",
              "Your Fortnite sessions will appear here.",
            )}
          </p>
        </div>
      ) : (
        rows.map((r) => (
          <div className="clip" key={r.id}>
            <button
              disabled={r.status === "recording" || !r.bytes}
              onClick={() => open(r)}
            >
              <span className="thumb">{r.duration ? <Play /> : <Film />}</span>
              <span className="clipname">
                {r.encoder === "import" ? t("Importado", "Imported") : "Fortnite"} · #{r.id}
                <small>
                  {new Date(r.started).toLocaleString(t("pt-BR", "en-US"))}
                </small>
              </span>
              <span className="clipmeta">
                {clock(r.duration)}
                <small>{labels(t)[r.status]}</small>
              </span>
            </button>
            {!more && (
              <button
                className="icon"
                disabled={r.status === "recording" || r.status === "scanning"}
                title={t("Excluir", "Delete")}
                onClick={() => remove(r)}
              >
                <Trash2 />
              </button>
            )}
          </div>
        ))
      )}
    </section>
  );
}
export function Player({
  clip,
  row,
  close,
  t,
  run,
  notify,
  update,
}: {
  clip: Clip;
  row: RecordRow;
  close: () => void;
  t: Translate;
  run: Run;
  notify: (m: string) => void;
  update: (c: Clip) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [visualKind, setVisualKind] = useState("elimination");
  const [crop, setCrop] = useState<{x:number;y:number;width:number;height:number}|null>(null);
  const [anchor, setAnchor] = useState<{x:number;y:number}|null>(null);
  const [frameMs, setFrameMs] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cropping, setCropping] = useState(false);
  useEffect(() => {
    if (cropping && canvas.current && ref.current) canvas.current.getContext("2d")?.drawImage(ref.current, 0, 0, 640, 360);
  }, [cropping]);
  const [templates, setTemplates] = useState<{kind: string; file: string}[]>([]);
  useEffect(() => { void invoke<{kind:string;file:string}[]>("ai_visual_templates").then(setTemplates).catch(() => undefined); }, []);
  return (
    <section className="panel options">
      <div className="row">
        <button onClick={close}>
          <ArrowLeft />
          {t("Voltar", "Back")}
        </button>
        <strong>Fortnite · #{row.id}</strong>
      </div>
      <video
        ref={ref}
        src={convertFileSrc(clip.path)}
        controls
        preload="metadata"
        onError={() => notify(labels(t).damaged)}
      />
      <p>
        {row.quality} · {encoder(row.encoder)} · {bytes(row.bytes)} ·{" "}
        {t("Sessão", "Session")}{" "}
        {new Date(row.session).toLocaleString(t("pt-BR", "en-US"))}
      </p>
      <h2>
        {t("Eventos visuais", "Visual events")} · {labels(t)[row.status]}
      </h2>
      <p>
        {t(
          "Confiança visual baseada na similaridade entre o marcador e a imagem. Não indica probabilidade de um evento do jogo.",
          "Visual confidence is based on similarity between the marker and the image. It is not a gameplay event probability.",
        )}
      </p>
      {clip.events.map((e) => (
        <div className="signal" key={`${e.ms}-${e.kind}`}>
          <button
            onClick={() => {
              if (ref.current) ref.current.currentTime = e.ms / 1000;
            }}
          >
            <Play />
            {clock(e.ms)}.{String(e.ms % 1000).padStart(3, "0")}
          </button>
          <span>
            {(labels(t)[e.kind] ?? e.kind)} · {t("Confiança", "Confidence")}{" "}
            {Math.round(e.confidence * 100)}%
          </span>
          {[1, -1].map((x) => (
            <button
              title={
                x === 1 ? t("Confirmar", "Confirm") : t("Rejeitar", "Reject")
              }
              className={"icon " + (x === e.review ? "chosen" : "")}
              key={x}
              onClick={() =>
                run(async () => {
                  await invoke("review", {
                    id: row.id,
                    ms: e.ms,
                    kind: e.kind,
                    score: e.review === x ? 0 : x,
                  });
                  update({
                    ...(await invoke<Omit<Clip, "id">>("video", {
                      id: row.id,
                    })),
                    id: row.id,
                  });
                })
              }
            >
              {x === 1 ? <Check /> : <X />}
            </button>
          ))}
        </div>
      ))}
      <div className="row"><label>{t("Evento do marcador", "Marker event")} <select value={visualKind} onChange={(e) => setVisualKind(e.target.value)}>{["elimination","death","victory","storm","inventory","shield","health"].map((kind) => <option key={kind} value={kind}>{labels(t)[kind] ?? kind}</option>)}</select></label><button onClick={() => run(async () => { const added=await invoke<boolean>("ai_visual_add_template",{kind:visualKind}); if (added) { setTemplates(await invoke("ai_visual_templates")); notify(t("Marcador visual adicionado.","Visual marker added.")); } })}>{t("Adicionar recorte PNG", "Add PNG crop")}</button><button disabled={!templates.length} onClick={() => run(async () => { const count=await invoke<number>("ai_visual_scan",{id:row.id}); update({...(await invoke<Omit<Clip,"id">>("video",{id:row.id})),id:row.id}); notify(t(`${count} eventos visuais detectados para revisão.`,`${count} visual events detected for review.`)); })}>{t("Analisar marcadores", "Scan markers")}</button></div>
      <button onClick={() => {
        const video = ref.current;
        if (!video || video.readyState < 2 || video.seeking) return;
        video.pause();
        setFrameMs(Math.round(video.currentTime * 1000));
        setCrop(null);
        setAnchor(null);
        setCropping(true);
      }}>{t("Criar marcador do vídeo", "Create marker from video")}</button>
      {cropping && <div>
        <p>{t("Arraste sobre o HUD para selecionar o marcador.", "Drag over the HUD to select a marker.")}</p>
        <div style={{position:"relative",width:"100%",maxWidth:640}}>
          <canvas ref={canvas} width={640} height={360} style={{width:"100%",display:"block",touchAction:"none",cursor:"crosshair"}}
            onPointerDown={(e) => {
              const b=e.currentTarget.getBoundingClientRect();
              const x=Math.max(0,Math.min(640,Math.round((e.clientX-b.left)*640/b.width)));
              const y=Math.max(0,Math.min(360,Math.round((e.clientY-b.top)*360/b.height)));
              e.currentTarget.setPointerCapture(e.pointerId);
              setAnchor({x,y}); setCrop(null);
            }}
            onPointerMove={(e) => {
              if (!anchor) return;
              const b=e.currentTarget.getBoundingClientRect();
              const x=Math.max(0,Math.min(640,Math.round((e.clientX-b.left)*640/b.width)));
              const y=Math.max(0,Math.min(360,Math.round((e.clientY-b.top)*360/b.height)));
              setCrop({x:Math.min(x,anchor.x),y:Math.min(y,anchor.y),width:Math.abs(x-anchor.x),height:Math.abs(y-anchor.y)});
            }}
            onPointerUp={() => setAnchor(null)}
            onPointerCancel={() => {setAnchor(null);setCrop(null);}} />
          {crop && <div style={{position:"absolute",pointerEvents:"none",boxSizing:"border-box",border:"2px solid #22c55e",left:(crop.x/640*100)+"%",top:(crop.y/360*100)+"%",width:(crop.width/640*100)+"%",height:(crop.height/360*100)+"%"}} />}
        </div>
        <p>{crop ? crop.width+" × "+crop.height : "12–320 × 12–240 px"}</p>
        <div className="row">
          <button disabled={!crop || !!anchor || crop.width<12 || crop.height<12 || crop.width>320 || crop.height>240} onClick={() => {
            if (!crop) return;
            run(async () => {
              await invoke("ai_visual_create_template",{data:{id:row.id,ms:frameMs,...crop,kind:visualKind}});
              setTemplates(await invoke("ai_visual_templates"));
              setCropping(false);
              notify(t("Marcador visual criado.","Visual marker created."));
            });
          }}>{t("Salvar marcador","Save marker")}</button>
          <button onClick={() => setCropping(false)}>{t("Cancelar","Cancel")}</button>
        </div>
      </div>}
      <p>{t(`Marcadores locais: ${templates.length}. Use um recorte do HUD PNG na escala de análise 640×360. Detecções exigem duas amostras consecutivas e devem ser confirmadas; elas não medem habilidade.`, `Local markers: ${templates.length}. Use a PNG HUD crop at the 640×360 analysis scale. Detections require two consecutive samples and must be confirmed; they do not measure skill.`)}</p>
      {templates.map((marker) => <div className="row" key={marker.file}><span>{labels(t)[marker.kind] ?? marker.kind} · {marker.file}</span><button onClick={() => { if (!window.confirm(t("Remover este marcador local? Os eventos já revisados permanecem no histórico.","Remove this local marker? Previously reviewed events remain in history."))) return; run(async () => { await invoke("ai_visual_remove_template",{file:marker.file}); setTemplates(await invoke("ai_visual_templates")); }); }}>{t("Remover", "Remove")}</button></div>)}
      <button
        onClick={() =>
          run(async () => {
            if (
              await invoke("export_clip", {
                id: row.id,
                ms: Math.round((ref.current?.currentTime ?? 0) * 1000),
              })
            )
              notify(t("Clipe exportado.", "Clip exported."));
          })
        }
      >
        {t(
          "Exportar 10 segundos ao redor do instante atual",
          "Export 10 seconds around current timestamp",
        )}
      </button>
      <p className="path">{clip.path}</p>
    </section>
  );
}
