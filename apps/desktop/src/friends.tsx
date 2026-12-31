import { useEffect, useState } from "react";
import { supabase } from "./auth";
import type { Translate } from "./data";

type Profile = { id: string; display_name: string };
type Request = { id: string; requester: string; recipient: string; status: "pending" | "accepted" };
type Block = { blocked: string };

export function Friends({ userId, t }: { userId: string; t: Translate }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function refresh() {
    const [people, links, blocked] = await Promise.all([
      supabase.from("profiles").select("id,display_name").eq("visibility", "public").order("display_name").limit(50),
      supabase.from("friend_requests").select("id,requester,recipient,status").limit(100),
      supabase.from("user_blocks").select("blocked").eq("blocker", userId).limit(100),
    ]);
    if (people.error || links.error || blocked.error) throw Error("friends_unavailable");
    setProfiles(people.data ?? []);
    setRequests((links.data ?? []) as Request[]);
    setBlocks(blocked.data ?? []);
  }
  useEffect(() => { void refresh().catch(() => setMessage(t("Amigos indisponíveis. Verifique a conexão e a migration social.", "Friends unavailable. Check the connection and social migration."))); }, [userId]);
  async function run(name: string, args: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.rpc(name, args);
      if (error) throw error;
      await refresh();
      setMessage(t("Lista atualizada.", "List updated."));
    } catch {
      setMessage(t("Operação indisponível. Verifique a conexão ou o limite de solicitações.", "Action unavailable. Check your connection or request limit."));
    } finally {
      setBusy(false);
    }
  }
  const blocked = new Set(blocks.map((block) => block.blocked));
  const display = (id: string) => profiles.find((person) => person.id === id)?.display_name ?? id.slice(0, 8);
  const incoming = requests.filter((request) => request.recipient === userId && request.status === "pending");
  const outgoing = requests.filter((request) => request.requester === userId && request.status === "pending");
  const accepted = requests.filter((request) => request.status === "accepted");
  return <section><hr/><h2>{t("Amigos", "Friends")}</h2>
    <p>{t("Solicitações e bloqueios são opcionais. Perfis públicos aparecem na lista; dados de treino continuam privados por padrão.", "Requests and blocks are optional. Public profiles appear in the list; practice data remains private by default.")}</p>
    <button disabled={busy} onClick={() => { void refresh().catch(() => setMessage(t("Não foi possível atualizar.", "Could not refresh."))); }}>{t("Atualizar amigos", "Refresh friends")}</button>
    {message && <p role="status">{message}</p>}
    <h3>{t("Solicitações recebidas", "Incoming requests")}</h3>
    {!incoming.length && <p>{t("Nenhuma solicitação.", "No requests.")}</p>}
    {incoming.map((request) => <div className="row" key={request.id}><strong>{display(request.requester)}</strong><button disabled={busy} onClick={() => void run("respond_friend", { request_id: request.id, accept_request: true })}>{t("Aceitar", "Accept")}</button><button disabled={busy} onClick={() => void run("respond_friend", { request_id: request.id, accept_request: false })}>{t("Recusar", "Decline")}</button><button disabled={busy} onClick={() => void run("block_account", { target: request.requester })}>{t("Bloquear", "Block")}</button></div>)}
    <h3>{t("Amigos e convites enviados", "Friends and sent requests")}</h3>
    {!accepted.length && !outgoing.length && <p>{t("Nenhum contato ainda.", "No contacts yet.")}</p>}
    {[...accepted, ...outgoing].map((request) => { const other = request.requester === userId ? request.recipient : request.requester; return <div className="row" key={request.id}><strong>{display(other)} · {request.status === "accepted" ? t("amigo", "friend") : t("aguardando", "pending")}</strong><button disabled={busy} onClick={() => void run("remove_friend", { request_id: request.id })}>{t("Remover", "Remove")}</button><button disabled={busy} onClick={() => void run("block_account", { target: other })}>{t("Bloquear", "Block")}</button></div>; })}
    <h3>{t("Perfis públicos", "Public profiles")}</h3>
    {profiles.filter((person) => person.id !== userId && !blocked.has(person.id) && !requests.some((request) => request.requester === person.id || request.recipient === person.id)).map((person) => <div className="row" key={person.id}><strong>{person.display_name}</strong><button disabled={busy} onClick={() => void run("request_friend", { target: person.id })}>{t("Solicitar amizade", "Send friend request")}</button></div>)}
    {blocks.length > 0 && <><h3>{t("Bloqueados", "Blocked")}</h3>{blocks.map((block) => <div className="row" key={block.blocked}><strong>{display(block.blocked)}</strong><button disabled={busy} onClick={() => void run("unblock_account", { target: block.blocked })}>{t("Desbloquear", "Unblock")}</button></div>)}</>}
  </section>;
}
