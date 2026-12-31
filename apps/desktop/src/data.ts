export type Config = {
  folder: string;
  height: number;
  fps: number;
  mbps: number;
  quota: number;
  cpu: boolean;
};
export type Target = { pid: number; hwnd: number };
export type RecordRow = {
  id: number;
  session: number;
  started: number;
  encoder: string;
  quality: string;
  duration: number;
  bytes: number;
  status: string;
  count: number;
};
export type Signal = {
  ms: number;
  kind: string;
  confidence: number;
  review: number;
};
export type Snapshot = {
  game: { running: boolean; windows: Target[] };
  cpu: number | null;
  memory: [number, number] | null;
  disk: [number, number] | null;
  config: Config;
  checking: boolean;
  encoder: string | null;
  active: { id: number; seconds: number; bytes: number } | null;
  paused: boolean;
  scanning: number | null;
  version: number;
  notice: string | null;
};
export type Translate = (pt: string, en: string) => string;
export function clock(ms: number) {
  return [
    Math.floor(ms / 3600000),
    Math.floor(ms / 60000) % 60,
    Math.floor(ms / 1000) % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function bytes(n: number) {
  return n >= 1e9
    ? (n / 1e9).toFixed(1) + " GB"
    : n >= 1e6
      ? (n / 1e6).toFixed(1) + " MB"
      : n
        ? Math.ceil(n / 1000) + " KB"
        : "0 MB";
}
export function summary(rows: RecordRow[]) {
  const saved = rows.filter((r) => r.duration > 0);
  return {
    sessions: new Set(saved.map((r) => r.session)).size,
    duration: saved.reduce((n, r) => n + r.duration, 0),
    events: rows.reduce((n, r) => n + r.count, 0),
    storage: rows.reduce((n, r) => n + r.bytes, 0),
  };
}
export function encoder(name: string | null) {
  return (
    (
      {
        h264_nvenc: "NVENC",
        h264_qsv: "Intel QSV",
        h264_amf: "AMD AMF",
        libx264: "CPU • x264",
      } as Record<string, string>
    )[name ?? ""] ?? "—"
  );
}
export function labels(t: Translate): Record<string, string> {
  return {
    elimination: t("Eliminação visual", "Visual elimination"),
    death: t("Morte visual", "Visual death"),
    victory: t("Vitória visual", "Visual victory"),
    storm: t("Tempestade visual", "Visual storm"),
    inventory: t("Inventário visual", "Visual inventory"),
    shield: t("Escudo visual", "Visual shield"),
    health: t("Vida visual", "Visual health"),
    auth_ok: t("Sessão autenticada.", "Session authenticated."),
    auth_callback: t(
      "Link inválido, expirado ou sem solicitação ativa neste dispositivo. Inicie o login novamente.",
      "Invalid or expired link, or no active request on this device. Start sign-in again.",
    ),
    auth_expired: t("A solicitação de login expirou neste dispositivo. Comece novamente.", "Sign-in request expired on this device. Start again."),
    auth_verifier: t("A verificação PKCE não foi encontrada. Inicie o login novamente neste dispositivo.", "PKCE verifier missing. Start sign-in again on this device."),
    auth_exchange: t("O provedor retornou ao CLUTCH, mas o Supabase recusou a sessão. Tente novamente.", "Provider returned to CLUTCH, but Supabase rejected the session. Try again."),
    auth_busy: t("Outra autenticação está em andamento.", "Another sign-in is in progress."),
    auth_denied: t("A autorização foi cancelada ou negada pelo provedor.", "Authorization was cancelled or denied by the provider."),
    auth_protocol: t("Não foi possível registrar o protocolo de retorno do CLUTCH.", "Could not register CLUTCH callback protocol."),
    auth_browser: t("Não foi possível abrir o navegador padrão.", "Could not open the default browser."),
    auth_storage: t(
      "Não foi possível acessar o armazenamento seguro da conta. As funções locais continuam disponíveis.",
      "Could not access secure account storage. Local features remain available.",
    ),
    tools: t(
      "Os componentes de vídeo estão indisponíveis. A instalação usa o pacote Gyan.FFmpeg do WinGet e aceita seus termos GPLv3. Se o WinGet não estiver disponível, instale o App Installer do Windows.",
      "Video components unavailable. Setup uses Gyan.FFmpeg from WinGet and accepts its GPLv3 terms. If WinGet is unavailable, install Windows App Installer.",
    ),
    window: t(
      "Janela do Fortnite indisponível. Restaure o jogo e selecione novamente.",
      "Fortnite window unavailable. Restore the game and select it again.",
    ),
    capture: t(
      "Gravação interrompida. Confira o arquivo e tente a opção CPU.",
      "Recording interrupted. Check the file and try CPU mode.",
    ),
    damaged: t(
      "Vídeo incompleto ou ilegível. O arquivo foi preservado.",
      "Incomplete or unreadable video. The file was preserved.",
    ),
    database: t("Erro ao acessar o banco local.", "Local database error."),
    busy: t(
      "Aguarde o fim da operação atual.",
      "Wait for the current operation to finish.",
    ),
    space: t(
      "Espaço insuficiente ou limite atingido. Mantenha mais de 1 GB livre.",
      "Disk low or quota reached. Keep over 1 GB free.",
    ),
    settings: t(
      "Confira os valores de gravação.",
      "Check your recording settings.",
    ),
    folder: t(
      "Verifique o acesso à pasta local.",
      "Check local folder permissions.",
    ),
    missing: t("Arquivo indisponível ou movido.", "File missing or moved."),
    export: t(
      "Escolha um novo nome e uma pasta gravável.",
      "Choose a new filename and writable folder.",
    ),
    consent: t(
      "Autorize a captura para continuar.",
      "Authorize capture to continue.",
    ),
    job: t(
      "Falha ao proteger o processo de captura.",
      "Could not secure the capture process.",
    ),
    failed: t("Falha", "Failed"),
    pending: t("Na fila", "Queued"),
    recording: t("Gravando", "Recording"),
    scanning: t("Analisando", "Analyzing"),
    ready: t("Concluída", "Ready"),
    dark: t("Tela escura", "Dark frame sequence"),
    change: t("Mudança visual", "Visual change"),
  };
}
