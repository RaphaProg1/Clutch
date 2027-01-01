import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { supabase } from "./auth";
import type { Translate } from "./data";

type Practice = { id: number; mode: string; peripheral: string; hits: number; shots: number; elapsed: number; settings: string };
type Score = { id: string; owner: string; drill: string; score: number; profiles: { display_name: string }[] | null };
const drills = ["flick", "tracking", "reflex", "precision", "switch", "moving", "movement", "recoil"];
function duration(ms: number) { return ([30,60,120] as const).find((s) => Math.abs(ms-s*1000)<=5000); }
function waypoints(settings: string): number { try { const n=JSON.parse(settings).waypoints; return Number.isInteger(n)&&n>=0&&n<=1000?n:0; } catch {return 0;} }
export function Leaderboard({ userId, t }: { userId: string; t: Translate }) {
  const [drill,setDrill]=useState("flick"),[peripheral,setPeripheral]=useState("mouse"),[seconds,setSeconds]=useState(30);
  const [scores,setScores]=useState<Score[]>([]),[practice,setPractice]=useState<Practice[]>([]),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  async function refresh(){
    const [remote,local]=await Promise.all([
      supabase.from("community_scores").select("id,owner,drill,score,profiles(display_name)").eq("drill",drill).eq("peripheral",peripheral).eq("duration_seconds",seconds).order("score",{ascending:false}).limit(50),
      invoke<Practice[]>("practice_history"),
    ]);
    if(remote.error) throw remote.error;
    setScores((remote.data ?? []) as Score[]);setPractice(local);
  }
  useEffect(()=>{void refresh().catch(()=>setMessage(t("Ranking indisponível: conexão ou migration pendente.","Leaderboard unavailable: connection or migration pending.")));},[drill,peripheral,seconds,userId]);
  async function publish(row:Practice){
    const length=duration(row.elapsed); if(!length)return;
    if(!window.confirm(t("Publicar voluntariamente este resultado como não verificado?", "Voluntarily publish this result as unverified?")))return;
    setBusy(true);setMessage("");
    try {
      const hits=row.mode==="movement"?waypoints(row.settings):row.hits;
      const {error}=await supabase.rpc("submit_practice_score",{p_drill:row.mode,p_peripheral:row.peripheral,p_duration_seconds:length,p_hits:hits,p_shots:row.shots});
      if(error)throw error;
      await refresh();setMessage(t("Resultado enviado como não verificado.","Result submitted as unverified."));
    } catch {setMessage(t("Envio recusado. Verifique perfil público, conexão e limite diário.","Submission rejected. Check public profile, connection and daily limit."));}
    finally {setBusy(false);}
  }
  async function remove(id:string){
    if(!window.confirm(t("Remover seu resultado público?", "Remove your public result?")))return;
    setBusy(true);
    try { const {error}=await supabase.from("community_scores").delete().eq("id",id).eq("owner",userId);if(error)throw error;await refresh(); }
    catch {setMessage(t("Não foi possível remover o resultado.","Could not remove result."));}
    finally {setBusy(false);}
  }
  return <section><hr/><h2>{t("Ranking comunitário", "Community leaderboard")}</h2><p>{t("Resultados de treino enviados pelos próprios jogadores. Todos são NÃO VERIFICADOS; não são rankings competitivos oficiais nem resultados do Fortnite.","Practice results submitted by players. All are UNVERIFIED; these are neither official competitive rankings nor Fortnite results.")}</p>
    <div className="leaderboard-filters"><label>{t("Exercício","Drill")} <select value={drill} onChange={e=>setDrill(e.target.value)}>{drills.map(d=><option key={d} value={d}>{d}</option>)}</select></label><label>{t("Entrada","Input")} <select value={peripheral} onChange={e=>setPeripheral(e.target.value)}><option value="mouse">Mouse</option><option value="controller">{t("Controle","Controller")}</option></select></label><label>{t("Duração","Duration")} <select value={seconds} onChange={e=>setSeconds(Number(e.target.value))}><option value={30}>30 s</option><option value={60}>60 s</option><option value={120}>120 s</option></select></label><button disabled={busy} onClick={()=>void refresh().catch(()=>setMessage(t("Não foi possível atualizar.","Could not refresh.")))}>{t("Atualizar","Refresh")}</button></div>
    {message&&<p role="status">{message}</p>}
    {scores.length===0?<p>{t("Nenhum resultado público neste filtro.","No public results for this filter.")}</p>:scores.map((score,index)=><div className="row" key={score.id}><strong>#{index+1} · {score.profiles?.[0]?.display_name ?? t("Perfil privado","Private profile")}</strong><span>{score.score}{score.drill==="movement"?t(" pontos"," waypoints"):"%"} · {t("não verificado","unverified")}</span>{score.owner===userId&&<button disabled={busy} onClick={()=>void remove(score.id)}>{t("Remover","Remove")}</button>}</div>)}
    <h3>{t("Publicar um resultado local", "Publish a local result")}</h3><p>{t("É necessário um perfil público. A publicação é opcional e limitada pelo servidor.","A public profile is required. Publishing is optional and server-limited.")}</p>{practice.filter(row=>row.mode===drill&&row.peripheral===peripheral&&duration(row.elapsed)===seconds&&(row.mode==="movement"||row.shots>=10)).slice(0,5).map(row=><div className="row" key={row.id}><span>#{row.id} · {row.mode==="movement"?`${waypoints(row.settings)} ${t("pontos","waypoints")}`:`${row.hits}/${row.shots} · ${Math.round(100*row.hits/row.shots)}%`}</span><button disabled={busy} onClick={()=>void publish(row)}>{t("Publicar como não verificado","Publish as unverified")}</button></div>)}
  </section>;
}
