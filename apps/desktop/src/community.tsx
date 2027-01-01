import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { supabase } from "./auth";
import { diagnose, type CoachData } from "./coach-engine";
import { Leaderboard } from "./leaderboard";
import type { Translate } from "./data";

type Report = { id: string; owner: string; title: string; body: unknown; created_at: string };
type Props = { userId: string; t: Translate; onProfile: () => void };

function CommunityReports({ userId, t, onProfile }: Props) {
  const [profile, setProfile] = useState<{ display_name: string; visibility: string } | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const { data, error } = await supabase.from("reports")
      .select("id,owner,title,body,created_at")
      .eq("visibility", "public")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    setReports(data ?? []);
  }

  useEffect(() => {
    let active = true;
    void supabase.from("profiles").select("display_name,visibility").eq("id", userId).maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setStatus(error.message);
        else setProfile(data);
      });
    void refresh().catch((error) => { if (active) setStatus(String(error)); });
    return () => { active = false; };
  }, [userId]);

  async function run(work: () => Promise<boolean | void>) {
    if (busy) return;
    setBusy(true);
    setStatus("");
    try {
      if (await work() !== false) setStatus(t("Concluído", "Done"));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    const data = await invoke<CoachData>("journal");
    const profiles = [...new Set(data.matches.filter((match) => match.reviewed)
      .map((match) => JSON.stringify([match.mode, match.peripheral])))];
    const summary = profiles.map((key) => {
      const [mode, peripheral] = JSON.parse(key) as string[];
      const report = diagnose(data, mode, peripheral);
      return {
        mode,
        peripheral,
        matches: report.matches,
        categories: report.recommendations.map((item) => ({
          category: item.category,
          priority: item.priority,
          support: item.support,
        })),
      };
    });
    if (!summary.some((item) => item.matches >= 7)) {
      throw Error(t("Revise sete partidas de um perfil primeiro.", "Review seven matches in one profile first."));
    }
    if (!window.confirm(t("Publicar resumo estatístico sem vídeos ou anotações?", "Publish statistical summary without videos or notes?"))) return false;
    const { error } = await supabase.from("reports").insert({
      owner: userId,
      title: t("Resumo de desempenho", "Performance summary"),
      body: summary,
      visibility: "public",
    });
    if (error) throw error;
    await refresh();
  }

  return <section className="community-reports">
    <div className="account-section-heading">
      <div><h2>{t("Comunidade e relatórios", "Community and reports")}</h2>
        <p>{t("Resumos publicados voluntariamente; desempenho não verificado.", "Voluntarily published summaries; performance is unverified.")}</p></div>
      <button disabled={busy} onClick={() => void run(refresh)}>{t("Atualizar", "Refresh")}</button>
    </div>
    <div className="account-visibility">
      <div><strong>{profile?.display_name ?? t("Perfil sem nome", "Unnamed profile")}</strong>
        <span>{profile?.visibility === "public" ? t("Perfil público", "Public profile") : t("Perfil privado", "Private profile")}</span></div>
      <button onClick={onProfile}>{t("Gerenciar perfil", "Manage profile")}</button>
    </div>
    <div className="account-actions">
      <button className="primary" disabled={busy || profile?.visibility !== "public"} onClick={() => void run(publish)}>{t("Publicar resumo", "Publish summary")}</button>
      {profile?.visibility !== "public" && <span>{t("Ative o perfil público para publicar.", "Make your profile public to publish.")}</span>}
    </div>
    {status && <p role="status">{status}</p>}
    {reports.length === 0 ? <p className="account-empty">{t("Nenhum resumo público por enquanto.", "No public summaries yet.")}</p> :
      <div className="account-list">{reports.map((report) => <article key={report.id} className="account-list-item">
        <div><strong>{report.title}</strong><small>{new Date(report.created_at).toLocaleDateString()}</small></div>
        <details><summary>{t("Ver dados", "View data")}</summary><pre>{JSON.stringify(report.body, null, 2)}</pre></details>
        {report.owner === userId ? <button disabled={busy} onClick={() => void run(async () => {
          const { error } = await supabase.from("reports").delete().eq("id", report.id).eq("owner", userId);
          if (error) throw error;
          await refresh();
        })}>{t("Excluir", "Delete")}</button> : <button disabled={busy} onClick={() => void run(async () => {
          const reason = window.prompt(t("Motivo da denúncia", "Report reason"))?.trim();
          if (!reason) return false;
          const { error } = await supabase.from("moderation_reports").insert({ reporter: userId, report: report.id, reason: reason.slice(0, 1000) });
          if (error) throw error;
        })}>{t("Denunciar", "Report")}</button>}
      </article>)}</div>}
  </section>;
}

export function Community(props: Props) {
  return <><CommunityReports {...props} /><Leaderboard userId={props.userId} t={props.t} /></>;
}
