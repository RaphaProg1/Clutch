import {useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {supabase} from './auth'
import type {Translate} from './data'
export function CloudBackup({userId,t}:{userId:string,t:Translate}){
 const [consent,allow]=useState(false),[busy,wait]=useState(false),[message,msg]=useState(''),[revision,rev]=useState<number|null>(null)
 const [preview,set]=useState<string>()
 async function perform(work:()=>Promise<void>){if(busy)return;wait(true);msg('');try{await work()}catch{msg(t('Não foi possível concluir. Confira a conexão e as migrations do servidor.','Unable to complete. Check the connection and server migrations.'))}finally{wait(false)}}
 async function read(){
 const {data,error}=await supabase.from('backups').select('revision,updated_at,data').eq('owner',userId).maybeSingle()
 if(error)throw error
 rev(data?.revision??0);set(data?JSON.stringify(data.data):undefined)
 msg(data?t('Backup consultado. Revisão ','Backup loaded. Revision ')+data.revision:t('Nenhum backup online.','No cloud backup.'))
 }
 return <section><hr/><h2>{t('Backup online opcional','Optional cloud backup')}</h2>
 <p>{t('Envia o diário completo e até 100 registros recentes de exercícios e configurações. Inclui notas pessoais. Não inclui vídeos, caminhos de arquivos ou credenciais. Consulte a revisão remota antes de enviar.','Uploads the full journal and up to 100 recent practice and settings records. Includes personal notes. Does not include videos, file paths or credentials. Read the remote revision before uploading.')}</p>
 <label className="check"><input type="checkbox" checked={consent} onChange={e=>allow(e.target.checked)}/>{t('Autorizo o envio destes dados para minha conta.','I authorize uploading these data to my account.')}</label>
 <div className="row"><button disabled={busy} onClick={()=>void perform(read)}>{t('Consultar backup','Read backup')}</button>
 <button disabled={busy||!consent||revision===null} onClick={()=>void perform(async()=>{
 const journal=await invoke('journal'),practice=await invoke('practice_history'),loadouts=await invoke('loadout_history')
 const payload={schema:1,created:Date.now(),journal,practice,loadouts}
 if(new TextEncoder().encode(JSON.stringify(payload)).length>8_000_000)throw Error('size')
 const {error}=await supabase.rpc('write_own_backup',{payload,expected_revision:revision})
 if(error){if(error.code==='40001'){rev(null);msg(t('Outro dispositivo alterou o backup. Consulte novamente antes de substituir.','Another device changed this backup. Read it again before replacing.'));return}throw error}
 await read()
 })}>{t('Enviar backup','Upload backup')}</button>
 <button disabled={busy||!preview} onClick={()=>void perform(async()=>{if(await invoke('export_cloud_json',{json:preview}))msg(t('Backup exportado como JSON.','Backup exported as JSON.'))})}>{t('Baixar JSON','Download JSON')}</button>
 <button disabled={busy||!preview} onClick={()=>void perform(async()=>{
  if(!window.confirm(t('Mesclar exercícios e configurações do backup com os dados locais? Nenhum registro existente será apagado.','Merge practice and settings from the backup with local data? Existing records will not be deleted.')))return
  const added=await invoke<{practice:number;loadouts:number}>('import_cloud_training',{json:preview})
  msg(t(`Importados: ${added.practice} exercícios e ${added.loadouts} configurações.`,`Imported: ${added.practice} practice records and ${added.loadouts} settings.`))
 })}>{t('Restaurar treino e configurações','Restore practice and settings')}</button></div>
 {busy&&<p role="status">{t('Processando…','Processing…')}</p>}{message&&<p role="status">{message}</p>}
 <p>{t('A restauração é manual e não importa partidas sem vídeos correspondentes. A sincronização automática entre dispositivos ainda está indisponível.','Restore is manual and does not import matches without matching videos. Automatic synchronization across devices is still unavailable.')}</p>
 </section>
}
