import {useEffect,useState} from 'react';
import type {V2CommandIntent,V2Confirmation} from '@/lib/matching/matchingV2CommandClient';
type Props={intent:V2CommandIntent;writeEnabled:boolean;busy:boolean;onConfirm:(value:V2Confirmation)=>void;onCancel:()=>void};
const percent=(v:number|null)=>v===null?'—':v+'%';
export function MatchingV2ConfirmPanel({intent,writeEnabled,busy,onConfirm,onCancel}:Props){
 const [ack,setAck]=useState(false),[override,setOverride]=useState(false),[shared,setShared]=useState<string[]>([]),[time,setTime]=useState(Date.now);
 useEffect(()=>{setAck(false);setOverride(false);setShared([]);setTime(Date.now());const t=setInterval(()=>setTime(Date.now()),1000);return()=>clearInterval(t);},[intent]);
 const link='manual_override_required' in intent?intent:null,weights='global_effect' in intent?intent:null,rejection='companies' in intent?intent:null,correction='expected_head' in intent?intent:null;
 const permitted=writeEnabled&&intent.write_enabled;
 const expired=time>=intent.expires;
 const ready=ack&&(!link||override===link.manual_override_required&&shared.length===link.shared_relations.length&&link.shared_relations.every(s=>shared.includes(s.id)));
 const confirm=()=>{if(!permitted||busy||Date.now()>=intent.expires||!ready)return;onConfirm({confirmed:true,...(weights?{globalEffect:true}:{}),...(link?{manualOverride:override,sharedRelations:[...shared]}:{})});};
 return <section aria-label="Wijziging bevestigen" className="rounded-lg border p-4 space-y-3">
 <h3 className="font-semibold">{weights?'Matchingweging bevestigen':link?'Kandidaat koppelen':rejection?'Bulkafwijzing bevestigen':'Scorecorrectie bevestigen'}</h3>
 {weights&&<><p className="text-sm">De nieuwe weging geldt voor alle objecten. Bestaande scorecorrecties moeten opnieuw worden beoordeeld.</p><div className="grid grid-cols-2 gap-1 text-sm">{Object.entries(weights.weights).map(([k,v])=><span key={k}>{k}: {v}%</span>)}</div><p className="text-sm">{weights.total} kandidaten in het gecontroleerde dossier.</p><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th>Kandidaat</th><th>Positie</th><th>Score</th></tr></thead><tbody>{weights.rows.map(r=><tr key={r.relation_id}><td>{r.company}</td><td>{r.before_rank} → {r.after_rank}</td><td>{percent(r.before_score)} → {percent(r.after_score)}</td></tr>)}</tbody></table></div></>}
 {link&&<><p className="text-sm">Kwalificatie: {link.qualification}</p>{link.controls.length>0&&<ul className="list-disc pl-5 text-sm">{link.controls.map((v,i)=><li key={i}>{v}</li>)}</ul>}{link.manual_override_required&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={override} disabled={busy||expired} onChange={e=>setOverride(e.target.checked)}/>Ik bevestig de afwijkende kwalificatie.</label>}{link.shared_relations.map(r=><label key={r.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={shared.includes(r.id)} disabled={busy||expired} onChange={e=>setShared(s=>e.target.checked?[...s,r.id]:s.filter(id=>id!==r.id))}/>Gedeelde identiteit gecontroleerd: {r.name}</label>)}</>}
 {rejection&&<><p className="text-sm">{rejection.companies.length} kandidaten · reden: {rejection.reason}</p><ul className="list-disc pl-5 text-sm">{rejection.companies.map(c=><li key={c.id}>{c.name}</li>)}</ul></>}
 {correction&&<div className="text-sm space-y-1"><p>Oorspronkelijk {percent(correction.original_score)} → {percent(correction.proposed_score)}</p><p>Bewijsdekking: {percent(correction.coverage)} · kwalificatie: {correction.qualification}</p><p>Reden: {correction.reason}</p></div>}
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ack} disabled={busy||expired} onChange={e=>setAck(e.target.checked)}/>{weights?'Ik begrijp dat deze wijziging alle dossiers beïnvloedt.':'Ik bevestig de getoonde wijziging.'}</label>
 <p role="status" className="text-sm text-muted-foreground">{expired?'Voorstel verlopen. Maak een nieuw voorstel.':permitted?'Geldig voorstel · nog niet opgeslagen':'Opslag gesloten · uitsluitend controlevoorstel'}</p>
 <div className="flex gap-2"><button type="button" className="rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50" disabled={!permitted||busy||expired||!ready} onClick={confirm}>Definitief opslaan</button><button type="button" className="rounded border px-3 py-2" disabled={busy} onClick={onCancel}>Annuleren</button></div>
 </section>;
}
