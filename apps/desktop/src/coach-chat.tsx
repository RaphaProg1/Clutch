import { useState } from 'react';
import { diagnose, type CoachData } from './coach-engine';
import type { Translate } from './data';
export function CoachChat({data,mode,peripheral,t}:{data:CoachData;mode:string;peripheral:string;t:Translate}) {
 const [question,setQuestion]=useState('');
 const [history,setHistory]=useState<{q:string;a:string}[]>([]);
 const result=diagnose(data,mode,peripheral);
 function ask(){
 const q=question.trim(); if(!q)return;
 const aliases:Record<string,RegExp>={aim:/mira|aim|tracking|flick/i,position:/posi|cover|cobertura/i,movement:/mov|strafe/i,build:/build|constru/i,edit:/edit/i,resources:/recurso|invent|resource/i,team:/equipe|team|squad/i};
 const category=Object.keys(aliases).find(k=>aliases[k].test(q));
 const rec=category?result.recommendations.find(r=>r.category===category):result.recommendations[0];
 const a=!result.eligible?t(`Ainda faltam ${7-result.matches} partidas revisadas neste perfil.`,`Review ${7-result.matches} more matches in this profile.`):!rec?t('Não tenho evidência suficiente para responder sobre esse aspecto.','I lack sufficient evidence for this aspect.'):t(`Prioridade: ${rec.category} (${Math.round(rec.priority*100)}%). Evidência em ${rec.support} partidas. Revise: `,`Priority: ${rec.category} (${Math.round(rec.priority*100)}%). Evidence in ${rec.support} matches. Review: `)+rec.evidence.map(e=>`#${e.match_id}: ${e.note||e.category}`).join('; ');
 setHistory(h=>[...h,{q,a}].slice(-30));setQuestion('');
 }
 return <article><h3>{t('Consulta ao treinador local','Local coach query')}</h3><p>{t('Respostas por regras e evidências, sem modelo generativo.','Rule-based evidence responses, not a generative model.')}</p>{history.map((h,i)=><div key={i}><strong>{h.q}</strong><p>{h.a}</p></div>)}<form onSubmit={e=>{e.preventDefault();ask();}}><input value={question} maxLength={500} onChange={e=>setQuestion(e.target.value)} placeholder={t('Como melhorar minha mira?','How can I improve my aim?')}/><button type="submit">{t('Perguntar','Ask')}</button></form></article>;
}
