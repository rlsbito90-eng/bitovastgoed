// REVIEW ONLY: central matching computation; no write, no settings, no paging.
import {useEffect,useMemo,useState} from 'react';
import {createV2CommandClient,type V2CommandIntent,type V2Confirmation,type V2WeightPolicy} from '@/lib/matching/matchingV2CommandClient';
import {DirectoryUncertain} from '@/lib/matching/matchingDirectoryClient';
import {MatchingV2ConfirmPanel} from './MatchingV2ConfirmPanel';
import {supabase} from '@/integrations/supabase/client';
import {isBitoPreviewOrigin} from '@/lib/auth/previewSso';
import {IS_OFFLINE_PREVIEW} from '@/lib/auth/offlinePreview';
import {createMatchingDirectoryClient,type DirectoryPage,type DirectoryAssessment,type WeightedReview,type SupplementalReview,simulationDefaults,type SimulationWeights,type WeightSimulation,type DirectoryIntent,type DecisionIntent,type CorrectionPreview,type DirectoryRow,type ScoreCorrection} from '@/lib/matching/matchingDirectoryClient';
type ObjectChoice={id:string;adres:string|null;plaats:string|null};
const labels:Record<string,string>={passend:'Passend',te_verifieren:'Te verifiëren',afwijkend:'Afwijkend',onvoldoende:'Onvoldoende'};
export default function MatchingReadPilot(){
 const [objects,setObjects]=useState<ObjectChoice[]>([]),[id,setId]=useState('');
 const [page,setPage]=useState<DirectoryPage|null>(null),[assessment,setAssessment]=useState<DirectoryAssessment|null>(null);
 const [weights,setWeights]=useState<SimulationWeights>({...simulationDefaults}),[simulation,setSimulation]=useState<WeightSimulation|null>(null);
 const [selected,setSelected]=useState<string[]>([]),[reason,setReason]=useState(''),[linkPreview,setLinkPreview]=useState<DirectoryIntent|null>(null),[decisionPreview,setDecisionPreview]=useState<DecisionIntent|null>(null),[correctionPreview,setCorrectionPreview]=useState<CorrectionPreview|null>(null),[correctionRow,setCorrectionRow]=useState<DirectoryRow|null>(null),[correctionScore,setCorrectionScore]=useState(''),[correctionReason,setCorrectionReason]=useState('');
 const [intent,setIntent]=useState<V2CommandIntent|null>(null),[weightReason,setWeightReason]=useState(''),[uncertain,setUncertain]=useState(false);
 const [historical,setHistorical]=useState<V2WeightPolicy|null>(null);
 function clearWorkflow(){setHistorical(null);setIntent(null);setWeightReason('');setSelected([]);setReason('');setLinkPreview(null);setDecisionPreview(null);setCorrectionPreview(null);setCorrectionRow(null);setCorrectionScore('');setCorrectionReason('');}
 const totalWeight=Object.values(weights).reduce((a,b)=>a+b,0),validWeights=totalWeight===100&&Object.values(weights).filter(v=>v>0).length>=3;
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[elapsed,setElapsed]=useState(0);
 const allowed=isBitoPreviewOrigin(window.location.origin)&&!IS_OFFLINE_PREVIEW&&import.meta.env.VITE_SUPABASE_URL==='https://vyjocdlwfxrblusfngfq.supabase.co';
 // Deliberate hard gate: only a separately reviewed release may change this.
 const writeEnabled=false;
 const command=useMemo(()=>createV2CommandClient({enabled:allowed,writeEnabled,objectId:id,getBearer:async()=>{const r=await supabase.auth.getSession();return r.error?null:r.data.session?.access_token??null;}}),[allowed,id]);
 useEffect(()=>{let mounted=true;if(!allowed)return;
  void(async()=>{try{const r=await supabase.from('objecten').select('id,adres,plaats').is('soft_deleted_at',null).order('adres').limit(200);
   if(!mounted)return;if(r.error)throw Error('objects');setObjects(r.data??[]);
  }catch{if(mounted)setError('Objecten konden niet worden opgehaald.');}})();
  return()=>{mounted=false;};
 },[allowed]);
 function client(){return createMatchingDirectoryClient({enabled:allowed,objectId:id,linkEnabled:false,decisionEnabled:false,rankingAdminEnabled:false,
  getBearer:async()=>{const r=await supabase.auth.getSession();return r.error?null:r.data.session?.access_token??null;},
  // Same-origin Vercel protection cookie; end-user Supabase bearer stays in Authorization.
  fetcher:(input,init)=>fetch(input,{...init,credentials:'same-origin'})
 });}
 async function load(){
  // An ambiguous prior write cannot be retried by refreshing this component.
  // A full reload and independent dossier check are required.
  if(!id||busy||!allowed)return;setBusy(true);setError('');setPage(null);setAssessment(null);setSimulation(null);clearWorkflow();
  const started=performance.now();
  try{const p=await client().read();setPage(p);if(p.active_weights)setWeights({...p.active_weights});setElapsed(Math.round(performance.now()-started));}
  catch{setError('Matching niet beschikbaar of bron gewijzigd. Vernieuw de lijst.');}
  finally{setBusy(false);}
 }
 async function simulate(){
  if(!id||busy||!allowed||!validWeights)return;
  setBusy(true);setError('');setSimulation(null);
  try{setSimulation(await client().simulateWeights(weights));}catch{setError('Simulatie niet beschikbaar of bron gewijzigd. Vernieuw het dossier.');}finally{setBusy(false);}
 }
 async function prepareLink(row:DirectoryRow){
  if(busy||!allowed||!page?.rows.some(r=>r.relation_id===row.relation_id))return;
  setBusy(true);setError('');setLinkPreview(null);setIntent(null);
  try{const q={object_id:id,relation_id:row.relation_id,profile_id:row.profile_id};if(page.policy_revision){setIntent(await command.prepareLink(q));}else{const p=await client().prepare(q);if(p.write_enabled)throw Error('preview only');setLinkPreview(p);}}catch{setError('Koppelvoorstel niet beschikbaar. Vernieuw het dossier.');}finally{setBusy(false);}
 }
 async function prepareDecisions(){
  if(busy||!allowed||!selected.length||!reason||!page||selected.some(s=>!page.rows.some(r=>r.relation_id===s)))return;
  setBusy(true);setError('');setDecisionPreview(null);setIntent(null);
  try{const q={object_id:id,relation_ids:selected,status:'afgewezen' as const,reason};if(page.policy_revision){setIntent(await command.prepareDecisions(q));}else{const p=await client().prepareDecisions(q);if(p.write_enabled)throw Error('preview only');setDecisionPreview(p);}}catch{setError('Afwijsvoorstel niet beschikbaar. Vernieuw het dossier.');}finally{setBusy(false);}
 }
 async function previewCorrection(){
  if(busy||!allowed||!correctionRow||!correctionScore.trim()||!correctionReason.trim()||!page?.rows.some(r=>r.relation_id===correctionRow.relation_id))return;
  setBusy(true);setError('');setCorrectionPreview(null);setIntent(null);
  try{const q={object_id:id,relation_id:correctionRow.relation_id,profile_id:correctionRow.profile_id,score:Number(correctionScore),reason:correctionReason};if(page?.policy_revision){setIntent(await command.prepareCorrection({...q,expected_head:correctionRow.score_correction?.id??null}));}else setCorrectionPreview(await client().previewCorrection(q));}catch{setError('Correctie niet beschikbaar. Controleer score en reden.');}finally{setBusy(false);}
 }
 async function previousWeights(){
  if(!page?.policy_revision||busy||uncertain||!allowed)return;
  const expected=page.policy_revision;
  setBusy(true);setError('');setIntent(null);setSimulation(null);
  try{
   const current=historical??(await command.settings()).policy;
   if(!historical&&current.revision!==expected)throw Error('policy changed');
   if(current.previous_revision===null)return;
   const earlier=await command.weightVersion(current.previous_revision,expected);
   setHistorical(earlier);setWeights({...earlier.weights});setWeightReason('');
  }catch{setError('Versiehistorie niet beschikbaar of actieve weging gewijzigd. Vernieuw het dossier.');}
  finally{setBusy(false);}
 }
 function clearHistorical(){
  setHistorical(null);setIntent(null);setSimulation(null);setWeightReason('');
  if(page?.active_weights)setWeights({...page.active_weights});
 }
 async function prepareWeights(){
  if(!page?.policy_revision||!validWeights||!weightReason.trim()||busy||uncertain)return;
  setBusy(true);setError('');setIntent(null);
  try{setIntent(await command.prepareWeights({object_id:id,weights,reason:weightReason,expected_policy:page.policy_revision,restored_from:historical?.revision??null}));}
  catch{setError('Instellingenvoorstel niet beschikbaar. Vernieuw het dossier.');}finally{setBusy(false);}
 }
 async function confirmIntent(value:V2Confirmation){
  if(!writeEnabled||!intent||busy||uncertain)return;
  setBusy(true);setError('');
  try{await command.confirm(intent,value);clearWorkflow();setPage(null);setAssessment(null);setSimulation(null);const p=await client().read();setPage(p);if(p.active_weights)setWeights({...p.active_weights});}
  catch(e){setIntent(null);if(e instanceof DirectoryUncertain){setUncertain(true);setError('Opslag niet bevestigd. Controleer het dossier en voer de wijziging niet opnieuw uit.');}else setError('Wijziging niet bevestigd. Vernieuw het dossier.');}
  finally{setBusy(false);}
 }
 async function assess(relationId:string){
  if(busy||!allowed||!page?.rows.some(r=>r.relation_id===relationId))return;setBusy(true);setError('');setAssessment(null);
  try{setAssessment(await client().assess(relationId));}catch{setError('Beoordeling niet beschikbaar. Vernieuw het dossier.');}
  finally{setBusy(false);}
 }
 const weighted=(v:WeightedReview|undefined)=>v?<div className="rounded-md border p-3 flex flex-wrap gap-6"><div><p className="text-xs text-muted-foreground">Voorlopige matchscore</p><p className="text-xl font-semibold">{v.score===null?'—':v.score+'%'}</p></div><div><p className="text-xs text-muted-foreground">Bewijsdekking</p><p className="text-xl font-semibold">{v.coverage===null?'—':v.coverage+'%'}</p></div>{v.supplementalPoints!==undefined&&<div><p className="text-xs text-muted-foreground">Aanvullende punten</p><p className="text-xl font-semibold">{v.supplementalPoints===null?'—':v.supplementalPoints.toLocaleString('nl-NL')+' / '+(page?.active_weights?.aanvullend??5)}</p></div>}</div>:<p className="text-xs text-muted-foreground">Gewogen beoordeling niet beschikbaar.</p>;
 const correction=(value:ScoreCorrection|undefined)=>value?<div className="rounded border p-3 text-sm space-y-1"><p className="font-medium">Handmatige scorecorrectie</p><p>Oorspronkelijk {value.original_score}% · Correctie {value.proposed_score}% · Actief {value.effective_score??'—'}{value.effective_score===null?'':'%'}</p><p>{value.reason}</p>{value.requires_review&&<p className="font-medium">Opnieuw beoordelen: bron of instellingen gewijzigd.</p>}</div>:null;
 const supplemental=(values:SupplementalReview[]|undefined)=>values?<div className="rounded-md border p-3 space-y-2"><p className="font-medium text-sm">Aanvullende objectcriteria — indicatieve vergelijking</p><p className="text-xs text-muted-foreground">Ingevulde criteria tellen voorlopig als voorkeuren. Onbekende waarden leveren geen bewijs op; oppervlaktebasis en WALT moeten worden bevestigd.</p>{values.length?<ul className="text-sm space-y-1">{values.map(v=><li key={v.id} className="flex justify-between gap-2"><span>{({bouwjaar:'Bouwjaar',energielabel:'Energielabel',verhuurstatus:'Verhuurstatus',leegstand:'Leegstand',oppervlakte:'Oppervlakte',walt:'WALT'} as Record<string,string>)[v.id]}</span><span>{({aansluiting:'Sluit aan',afwijking:'Wijkt af',onbekend:'Onbekend',niet_ingevuld:'Niet ingevuld'})[v.status]}</span></li>)}</ul>:<p className="text-xs">Geen afzonderlijk zoekprofiel.</p>}</div>:null;
 const explanation=(title:string,items:string[])=><div><h4 className="font-medium text-sm">{title}</h4>{items.length?<ul className="list-disc pl-5 text-sm space-y-1">{items.map((s,i)=><li key={i}>{s}</li>)}</ul>:<p className="text-sm text-muted-foreground">Geen</p>}</div>;
 return <main className="min-h-screen bg-background text-foreground p-4 md:p-8"><section className="max-w-4xl mx-auto space-y-5">
 <p className="text-sm text-muted-foreground">Bito CRM · Besloten matchingpilot · Alleen lezen</p>
 <h1 className="text-2xl font-semibold">Centrale kopersmatching</h1>
 <p className="text-sm text-muted-foreground">De centrale server berekent de rangorde met actuele CRM-bronnen. Deze proef toont maximaal 25 resultaten per object. Koppelen, afwijzen en scorecorrectie kunnen worden voorbereid. Opslag en definitieve wijzigingen zijn uitgeschakeld.</p>
 {!allowed?<p role="alert">Onjuiste omgeving. Test gesloten.</p>:<div className="rounded-lg border p-4 space-y-3">
 <label htmlFor="review-object" className="block text-sm font-medium">Selecteer object</label>
 <select id="review-object" className="w-full rounded-md border bg-background p-2" value={id} disabled={busy} onChange={e=>{setId(e.target.value);setPage(null);setAssessment(null);setSimulation(null);clearWorkflow();setError('');}}>
 <option value="">Kies een dossier</option>{objects.map(o=><option key={o.id} value={o.id}>{[o.adres,o.plaats].filter(Boolean).join(', ')||'Object zonder adres'}</option>)}</select>
 <button className="rounded-md bg-primary text-primary-foreground px-4 py-2 disabled:opacity-50" disabled={!id||busy} onClick={()=>void load()}>{busy?'Bezig…':'Bereken matches'}</button>
 </div>}
 {allowed&&<section className="rounded-lg border p-4 space-y-3"><h2 className="font-semibold">Matchingweging simuleren</h2><p className="text-sm text-muted-foreground">Vergelijk dezelfde actuele dossiers met de standaardweging. Er wordt niets opgeslagen. Financiering en transactiesnelheid blijven 0% totdat betrouwbare brongegevens beschikbaar zijn.</p>
 <div className="grid gap-2 sm:grid-cols-2">{(Object.keys(simulationDefaults) as (keyof SimulationWeights)[]).map(k=><label key={k} className="flex items-center justify-between gap-2 text-sm"><span>{({locatie:'Locatie',vastgoed:'Vastgoedtype',strategie:'Strategie',budget:'Budget',rendement:'Rendement',aanvullend:'Aanvullende criteria',financiering:'Financiering',transactiesnelheid:'Transactiesnelheid'})[k]}</span><input aria-label={k} type="number" min={0} max={100} step={1} value={weights[k]} disabled={busy||k==='financiering'||k==='transactiesnelheid'} className="w-20 rounded border bg-background p-2" onChange={e=>{setHistorical(null);setWeights(w=>({...w,[k]:Math.max(0,Math.min(100,Math.trunc(Number(e.target.value)||0)))}));setSimulation(null);setIntent(null);}}/></label>)}</div>
 <p className="text-sm">Totaal: {totalWeight}% {!validWeights?' — exact 100% en minimaal drie actieve criteria vereist.':''}</p>
 <div className="flex flex-wrap gap-2"><button disabled={busy||!id||!validWeights} className="rounded bg-primary text-primary-foreground px-3 py-2 disabled:opacity-50" onClick={()=>void simulate()}>Vergelijk rangschikking</button><button disabled={busy} className="rounded border px-3 py-2" onClick={()=>{setHistorical(null);setWeights({...simulationDefaults});setSimulation(null);setIntent(null);}}>Standaardwaarden invullen</button></div>
 {page?.policy_revision&&<div className="space-y-2">
 <div className="rounded border p-3 space-y-2 text-sm"><p className="font-medium">Wegingshistorie</p><p>Actieve versie: <code>{page.policy_revision}</code></p>{historical&&<><p>Geselecteerde versie: <code>{historical.revision}</code></p><p>De historische waarden zijn ingevuld, nog niet opgeslagen. Herstel maakt een nieuwe versie aan; eerdere versies blijven intact.</p>{historical.previous_revision===null&&<p>Oudste versie bereikt.</p>}</>}<div className="flex flex-wrap gap-2"><button type="button" className="rounded border px-3 py-2 disabled:opacity-50" disabled={busy||uncertain||historical?.previous_revision===null} onClick={()=>void previousWeights()}>Eerdere versie laden</button>{historical&&<button type="button" className="rounded border px-3 py-2" disabled={busy} onClick={clearHistorical}>Terug naar actieve versie</button>}</div></div>
 <label className="block text-sm">Reden wijziging<textarea maxLength={1000} value={weightReason} disabled={busy} onChange={e=>{setWeightReason(e.target.value);setIntent(null);}} className="block w-full rounded border bg-background p-2"/></label><button type="button" className="rounded border px-3 py-2 disabled:opacity-50" disabled={busy||uncertain||!validWeights||!weightReason.trim()} onClick={()=>void prepareWeights()}>{historical?'Herstelvoorstel controleren':'Wijzigingsvoorstel controleren'}</button></div>}
 {simulation&&<div className="space-y-2"><p className="text-sm font-medium">{simulation.total} kandidaten berekend · {simulation.rows.length} getoond · niet opgeslagen</p><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="text-left">Kandidaat</th><th>Positie oud → nieuw</th><th>Score oud → nieuw</th><th>Dekking oud → nieuw</th></tr></thead><tbody>{simulation.rows.map(r=><tr key={r.relation_id} className="border-t"><td className="py-2">{r.company}{r.profile_changed&&<small className="block text-muted-foreground">Andere zoekroute</small>}</td><td className="text-center">{r.before_rank} → {r.after_rank}</td><td className="text-center">{r.before_score??'—'} → {r.after_score??'—'}</td><td className="text-center">{r.before_coverage??'—'} → {r.after_coverage??'—'}</td></tr>)}</tbody></table></div></div>}
 </section>}
 {intent&&<MatchingV2ConfirmPanel key={intent.ticket} intent={intent} writeEnabled={writeEnabled&&!uncertain} busy={busy} onConfirm={v=>void confirmIntent(v)} onCancel={()=>setIntent(null)}/>}
 {error&&<p role="alert" className="rounded-md border p-3">{error}</p>}
 {page&&<><p className="text-sm font-medium">{page.total} resultaten · {page.rows.length} getoond · {elapsed} ms</p>
 <p className="text-xs text-muted-foreground">Voorlopige weging: locatie 30%, vastgoedtype 20%, strategie 20%, budget 15%, rendement 10%. Aanvullende objectcriteria 5%. Voorlopige aanvullende voorkeuren: 5 punten bij aansluiting, 2,5 bij afwijking, onbekend bij onvoldoende gegevens. Andere bestaande afwijkingen tellen voorlopig als nul punten; de bestaande kwalificatie blijft leidend.</p>
 <section className="rounded-lg border p-4 space-y-3"><h2 className="font-semibold">Bulkafwijzing voorbereiden</h2><p className="text-sm">{selected.length} kandidaten geselecteerd</p><label className="block text-sm">Reden<select value={reason} disabled={busy} onChange={e=>{setReason(e.target.value);setDecisionPreview(null);setIntent(null);}} className="ml-2 rounded border bg-background p-2"><option value="">Kies reden</option>{Object.entries({type:'Vastgoedtype',locatie:'Locatie',budget:'Budget',rendement:'Rendement',strategie:'Strategie',huursituatie:'Huursituatie',staat:'Onderhoudsstaat',overig:'Overig'}).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><button disabled={busy||!selected.length||!reason} className="rounded border px-3 py-2 disabled:opacity-50" onClick={()=>void prepareDecisions()}>Controleer geselecteerde kandidaten</button>{decisionPreview&&<div className="rounded border p-3 text-sm"><strong>Afwijsvoorstel · niet opgeslagen</strong><ul>{decisionPreview.companies.map(c=><li key={c.id}>{c.name}</li>)}</ul><p>Reden: {decisionPreview.reason}</p></div>}</section>
 {page.rows.map(r=><article key={r.relation_id} className="rounded-lg border p-4 space-y-3">
 <div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{r.rank}. {r.company}</p><p className="text-sm text-muted-foreground">{r.profile} · {r.priority}</p></div><span className="text-sm">{labels[r.qualification]??r.qualification}</span></div>
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(r.relation_id)} disabled={busy} onChange={e=>{setSelected(s=>e.target.checked?[...s,r.relation_id]:s.filter(v=>v!==r.relation_id));setDecisionPreview(null);setIntent(null);}}/>Selecteren voor bulkafwijzing</label>
 {weighted(r.weighted_review)}{correction(r.score_correction)}{supplemental(r.supplemental_review)}{explanation('Aansluiting',r.evidence)}{explanation('Te controleren',r.review)}{explanation('Afwijkingen',r.differences)}
 <p className="text-sm"><strong>Rendement:</strong> {r.yield_explanation}</p>
 <button className="rounded-md border px-3 py-2 text-sm disabled:opacity-50" disabled={busy} onClick={()=>void assess(r.relation_id)}>Bekijk individuele beoordeling</button>
 <div className="flex flex-wrap gap-2"><button disabled={busy} className="rounded border px-3 py-2 text-sm" onClick={()=>void prepareLink(r)}>Koppeling voorbereiden</button><button disabled={busy||r.weighted_review?.score==null} className="rounded border px-3 py-2 text-sm disabled:opacity-50" onClick={()=>{setCorrectionRow(r);setCorrectionScore(String(r.weighted_review?.score??''));setCorrectionReason('');setCorrectionPreview(null);setIntent(null);}}>Scorecorrectie voorbereiden</button></div>
 {linkPreview?.relation_id===r.relation_id&&<section className="rounded border p-3 space-y-2 text-sm"><strong>Koppelvoorstel · niet opgeslagen</strong><p>Kwalificatie: {linkPreview.qualification}</p>{explanation('Controles',linkPreview.controls)}{linkPreview.manual_override_required&&<p>Handmatige bevestiging van afwijking vereist.</p>}{linkPreview.shared_relations.length>0&&explanation('Gedeelde identiteit controleren',linkPreview.shared_relations.map(x=>x.name))}</section>}
 {correctionRow?.relation_id===r.relation_id&&<section className="rounded border p-3 space-y-2 text-sm"><strong>Scorecorrectie · niet opgeslagen</strong><p>Oorspronkelijke score: {r.weighted_review?.score}%</p><label className="block">Voorgestelde score <input type="number" min={0} max={100} step={1} value={correctionScore} disabled={busy} onChange={e=>{setCorrectionScore(e.target.value);setCorrectionPreview(null);setIntent(null);}} className="w-20 rounded border bg-background p-2"/></label><label className="block">Reden<textarea maxLength={1000} value={correctionReason} disabled={busy} onChange={e=>{setCorrectionReason(e.target.value);setCorrectionPreview(null);setIntent(null);}} className="block w-full rounded border bg-background p-2"/></label><button disabled={busy||!correctionReason.trim()} className="rounded border px-3 py-2" onClick={()=>void previewCorrection()}>Controleer correctie</button>{correctionPreview&&<p>Voorstel: {correctionPreview.original_score}% → {correctionPreview.proposed_score}%. Bewijsdekking en kwalificatie blijven ongewijzigd. Niet opgeslagen.</p>}</section>}
 {assessment?.relation_id===r.relation_id&&<div className="border-t pt-3 space-y-3"><h3 className="font-medium">Individuele beoordeling</h3><p className="text-sm">{assessment.status} · {assessment.already_linked?'Reeds gekoppeld':'Niet gekoppeld'}</p>{assessment.routes.map((v,i)=><section key={i} className="rounded-md border p-3 space-y-2"><p className="font-medium">{v.profile} · {labels[v.qualification]??v.qualification}</p>{weighted(v.weighted_review)}{supplemental(v.supplemental_review)}{explanation('Aansluiting',v.evidence)}{explanation('Te controleren',v.review)}{explanation('Afwijkingen',v.differences)}<p className="text-sm">{v.yield_explanation}</p></section>)}</div>}
 </article>)}</>}
 </section></main>;
}
