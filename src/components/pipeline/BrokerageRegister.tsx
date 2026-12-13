import {useEffect,useRef,useState} from 'react';
import {brokerageRoundedShare,brokerageDecimalInput} from '@/lib/portal/brokerageMoney';
import {brokerageEligibleLinks} from '@/lib/portal/brokerageDossierChoices';
import type {BrokerageDraftVault,BrokerageWriteReview} from './BrokerageReviewContext';
import {Button} from '@/components/ui/button';
import {commercialFeePresets,suggestedCommercialFeeBp} from '@/lib/courtageStaffel';
import {brokerageCommand,brokeragePayload,validateBrokerageResult,revisionPayload,type BrokerageClient,type BrokerageCommand,type BrokeragePayload,type BrokerageSummary,type BrokerageRevision} from '@/lib/portal/brokerageRegisterContract';
export type BrokerageChoice={id:string;label:string;relationId?:string;dealId?:string|null;basisCents?:number|null};
export type BrokerageRegisterProps={objectId:string;client:BrokerageClient;relations:readonly BrokerageChoice[];bids:readonly BrokerageChoice[];deals:readonly BrokerageChoice[];askingPrice?:number|null;autoLoad?:boolean;draftOnly?:boolean;draftVault?:BrokerageDraftVault;writeReview?:BrokerageWriteReview;readOnly?:boolean};
const money=(c:number)=> (c/100).toLocaleString('nl-NL',{style:'currency',currency:'EUR'});
const fmt=(n:number)=>(n/100).toLocaleString('nl-NL',{maximumFractionDigits:2});
const statusLabels={concept:'Concept',voorgesteld:'Voorgesteld',akkoord_gecontroleerd:'Akkoord gecontroleerd',ingetrokken:'Ingetrokken'};
const field='block w-full rounded-md border bg-background p-2 text-sm';
const amount=brokerageDecimalInput;
const text=(s:string)=>s.trim()||null;
function initial(price:number|null|undefined):BrokeragePayload{
 return {status:'concept',basis_kind:'vraagprijs',basis_cents:price&&Number.isFinite(price)&&price>0?Math.round(price*100):null,basis_description:'Indicatieve vraagprijs',rate_bp:null,fixed_cents:null,bito_share_bp:10000,partner_allocations:[],bid_id:null,deal_id:null,exact_terms:null,evidence_reference:null,change_reason:'Nieuwe afspraak'};
}
function Choice({label,value,choices,onChange,disabled=false}:{label:string;value:string;choices:readonly BrokerageChoice[];onChange:(s:string)=>void;disabled?:boolean}){
 return <label className="block text-sm">{label}<select aria-label={label} className={field} disabled={disabled} value={value} onChange={e=>onChange(e.target.value)}><option value="">Selecteer</option>{value&&!choices.some(c=>c.id===value)&&<option value={value}>Historische koppeling ({value})</option>}{choices.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>;
}
function Editor({scope,summary,current,busy,onSave,onCancel}:{scope:BrokerageRegisterProps;summary:BrokerageSummary|null;current:BrokerageRevision|null;busy:boolean;onSave:(c:BrokerageCommand)=>void;onCancel:()=>void}){
 const draftKey=scope.objectId+':'+(summary?summary.id+':'+summary.revision:'new');
 const vault=scope.draftOnly&&!scope.readOnly?scope.draftVault:undefined;
 const [restored]=useState(()=>vault?.read(draftKey));
 const submitted=useRef(false);
 const [payer,setPayer]=useState(restored?.payer??summary?.payer_id??''),[side,setSide]=useState<'koper'|'verkoper'>(restored?.side??summary?.payer_side??'koper');
 const [p,setP]=useState<BrokeragePayload>(()=>restored?.payload??(current?{...revisionPayload(current),status:'concept',evidence_reference:null,change_reason:''}:initial(scope.askingPrice)));
 const [partner,setPartner]=useState(restored?.partner??''),[evidence,setEvidence]=useState(''),[confirmed,setConfirmed]=useState(false),[reason,setReason]=useState('');
 const locked=current?.status==='akkoord_gecontroleerd'||current?.status==='ingetrokken';
 const existing=Boolean(summary);
 useEffect(()=>{
  if(!locked&&!submitted.current)vault?.write(draftKey,{payer,side,payload:p,partner});
 },[vault,draftKey,payer,side,p,partner,locked]);
 const finish=(command:BrokerageCommand)=>{submitted.current=true;vault?.drop(draftKey);onSave(command);};
 const discard=()=>{submitted.current=true;vault?.drop(draftKey);onCancel();};
 const build=(payload:BrokeragePayload)=>brokerageCommand.safeParse({actie:'registreren',objectId:scope.objectId,streamId:summary?.id??null,payerId:payer,side,expectedRevision:summary?.revision??0,payload});
 const eligible=brokerageEligibleLinks(side,payer,scope.bids,scope.deals,p.bid_id,p.deal_id);
 const linksValid=(!p.bid_id||eligible.bids.some(b=>b.id===p.bid_id))&&(!p.deal_id||eligible.deals.some(d=>d.id===p.deal_id));
 const activePayer=scope.relations.some(r=>r.id===payer);
 const canWrite=activePayer&&linksValid&&!scope.readOnly&&p.partner_allocations.every(a=>a.relationId!==payer&&scope.relations.some(r=>r.id===a.relationId));
 const save=build(p);
 const proposal=current?.status==='concept'?build({...revisionPayload(current),status:'voorgesteld',change_reason:reason}):null;
 const checked=current?.status==='voorgesteld'?build({...revisionPayload(current),status:'akkoord_gecontroleerd',evidence_reference:text(evidence),change_reason:reason}):null;
 const total=p.partner_allocations.reduce((n,x)=>n+x.shareBp,0);
 const advise=p.basis_cents===null||p.partner_allocations.length?null:suggestedCommercialFeeBp(p.basis_cents/100);
 const gross=p.rate_bp!==null&&p.basis_cents!==null?Number.isSafeInteger(p.basis_cents)&&p.basis_cents>=0&&p.basis_cents<=100000000000000&&Number.isInteger(p.rate_bp)&&p.rate_bp>=0&&p.rate_bp<=10000?brokerageRoundedShare(p.basis_cents,p.rate_bp):null:p.fixed_cents;
 const patch=(v:Partial<BrokeragePayload>)=>setP(old=>({...old,...v}));
 const partners=(rows:BrokeragePayload['partner_allocations'])=>patch({partner_allocations:rows,bito_share_bp:10000-rows.reduce((n,x)=>n+x.shareBp,0)});
 const dirty=current?JSON.stringify({...p,status:current.status,change_reason:current.change_reason,evidence_reference:current.evidence_reference})!==JSON.stringify(revisionPayload(current)):true;
 return <div className="rounded-md border p-3 space-y-3">
  <h4 className="font-medium">{existing?'Nieuwe conceptversie':'Nieuwe commerciële afspraak'}</h4>
  {restored&&!locked&&<p role="status" className="text-xs">Onopgeslagen concept hersteld uit deze inlogsessie. Controleer koppelingen en bedragen opnieuw.</p>}
  {locked?<p className="text-sm">Deze afspraak is vergrendeld. Historische versies blijven beschikbaar.</p>:<fieldset disabled={busy} className="space-y-3">
   <Choice label="Betalingsplichtige relatie" value={payer} choices={scope.relations} disabled={existing} onChange={v=>{setPayer(v);patch({bid_id:null,deal_id:null});}}/>
   <label className="block text-sm">Betalingsplichtige zijde<select aria-label="Betalingsplichtige zijde" className={field} disabled={existing} value={side} onChange={e=>{setSide(e.target.value as typeof side);patch({bid_id:null,deal_id:null});}}><option value="koper">Koper</option><option value="verkoper">Verkoper</option></select></label>
   <label className="block text-sm">Grondslag<select aria-label="Grondslag" className={field} value={p.basis_kind} onChange={e=>{const k=e.target.value as BrokeragePayload['basis_kind'];patch({basis_kind:k,basis_cents:k==='vast_bedrag'?null:p.basis_cents,rate_bp:k==='vast_bedrag'?null:p.rate_bp,fixed_cents:k==='vast_bedrag'?p.fixed_cents:null});}}>{['vraagprijs','bod','overeengekomen_koopsom','vast_bedrag','maatwerk'].map(k=><option key={k} value={k}>{k.replaceAll('_',' ')}</option>)}</select></label>
   <label className="block text-sm">Omschrijving grondslag<input className={field} maxLength={1000} value={p.basis_description} onChange={e=>patch({basis_description:e.target.value})}/></label>
   {p.basis_kind==='vast_bedrag'?<label className="block text-sm">Vaste vergoeding (€ excl. btw)<input type="number" step=".01" min="0" className={field} value={p.fixed_cents===null?'':p.fixed_cents/100} onChange={e=>patch({fixed_cents:amount(e.target.value)})}/></label>:<>
    <label className="block text-sm">Grondslagbedrag (€)<input type="number" step=".01" min="0" className={field} value={p.basis_cents===null?'':p.basis_cents/100} onChange={e=>patch({basis_cents:amount(e.target.value)})}/></label>
    <label className="block text-sm">Courtage (%) excl. btw<input type="number" step=".01" min="0" max="100" className={field} value={p.rate_bp===null?'':p.rate_bp/100} onChange={e=>patch({rate_bp:amount(e.target.value)})}/></label>
    <div className="flex flex-wrap gap-1">{commercialFeePresets.map(q=><Button type="button" key={q.bp} size="sm" variant={p.rate_bp===q.bp?'default':'outline'} onClick={()=>patch({rate_bp:q.bp})}>{fmt(q.bp)}%</Button>)}</div>
    {advise!==null&&<Button type="button" size="sm" variant="outline" onClick={()=>patch({rate_bp:advise})}>Staffeladvies {fmt(advise)}% toepassen</Button>}
   </>}
   <Choice label="Gekoppeld bod (optioneel)" value={p.bid_id??''} choices={eligible.bids} onChange={v=>{const b=scope.bids.find(x=>x.id===v);patch({bid_id:v||null,...(p.basis_kind==='bod'&&b?.basisCents!==undefined?{basis_cents:b.basisCents}: {})});}}/>
   <Choice label="Gekoppelde deal (optioneel)" value={p.deal_id??''} choices={eligible.deals} onChange={v=>patch({deal_id:v||null})}/>
   <div className="space-y-2 border-t pt-2"><p className="text-sm font-medium">Interne verdeling</p>
   {p.partner_allocations.map((r,i)=><div className="flex flex-wrap items-end gap-2" key={r.relationId}><span className="text-sm">{scope.relations.find(x=>x.id===r.relationId)?.label??r.relationId}</span><label className="text-sm">Aandeel partner (%)<input type="number" min=".01" max="100" step=".01" className={field} value={r.shareBp/100} onChange={e=>partners(p.partner_allocations.map((x,n)=>n===i?{...x,shareBp:amount(e.target.value)??0}:x))}/></label><Button type="button" size="sm" variant="outline" onClick={()=>partners(p.partner_allocations.filter((_,n)=>n!==i))}>Verwijderen</Button></div>)}
   <Choice label="Samenwerkingspartner toevoegen" value={partner} choices={scope.relations.filter(r=>r.id!==payer&&!p.partner_allocations.some(x=>x.relationId===r.id))} onChange={setPartner}/>
   <Button type="button" size="sm" variant="outline" disabled={!partner||partner===payer||p.partner_allocations.length>=20||!scope.relations.some(r=>r.id===partner)||p.partner_allocations.some(r=>r.relationId===partner)} onClick={()=>{partners([...p.partner_allocations,{relationId:partner,shareBp:0}]);setPartner('');}}>Partner toevoegen</Button>
   <p className="text-sm">Bito: {fmt(10000-total)}% van totale courtage{gross!==null&&Number.isFinite(gross)&&total<=10000&&total>=0?' · '+money(brokerageRoundedShare(gross,10000-total)):''}</p></div>
   <label className="block text-sm">Exacte voorwaarden<textarea className={field} rows={4} maxLength={12000} value={p.exact_terms??''} onChange={e=>patch({exact_terms:e.target.value||null})}/></label>
   <label className="block text-sm">Reden nieuwe versie<input className={field} maxLength={1000} value={p.change_reason} onChange={e=>patch({change_reason:e.target.value})}/></label>
   <Button type="button" disabled={!save.success||!canWrite} onClick={()=>{if(save.success)finish(save.data);}}>Concept registreren</Button>
  </fieldset>}
  {!locked&&current&&!dirty&&<fieldset disabled={busy} className="border-t pt-3 space-y-2"><p className="text-sm font-medium">Opgeslagen versie v{current.revision}</p><p className="text-xs">Registreer alleen werkelijk uitgebrachte voorstellen en werkelijk ontvangen akkoorden. Dit verstuurt niets.</p>
   <label className="block text-sm">Reden statuswijziging<input className={field} maxLength={1000} value={reason} onChange={e=>{setReason(e.target.value);setConfirmed(false);}}/></label>
   {current.status==='concept'&&<Button type="button" variant="outline" disabled={!proposal?.success||!canWrite} onClick={()=>{if(proposal?.success)finish(proposal.data);}}>Voorstel registreren</Button>}
   {current.status==='voorgesteld'&&scope.draftOnly&&<p className="text-xs text-muted-foreground">Definitieve akkoordregistratie nog niet vrijgegeven; bewijs en juridische wijzigingsprocedure worden afzonderlijk ingericht.</p>}
   {current.status==='voorgesteld'&&!scope.draftOnly&&<><label className="block text-sm">Bewijsreferentie<input className={field} maxLength={500} value={evidence} onChange={e=>{setEvidence(e.target.value);setConfirmed(false);}}/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Ik heb het exacte voorstel, de ontvangen instemming en bevoegdheid van de partij gecontroleerd.</label><Button type="button" disabled={!confirmed||!checked?.success||!canWrite} onClick={()=>{if(confirmed&&checked?.success)finish(checked.data);}}>Gecontroleerd akkoord registreren</Button></>}
  </fieldset>}
  <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={discard}>Sluiten</Button>
 </div>;
}
export default function BrokerageRegister(props:BrokerageRegisterProps){
 return <Register key={props.objectId} {...props}/>;
}
function Register(props:BrokerageRegisterProps){
 const {objectId,client}=props;
 const [items,setItems]=useState<BrokerageSummary[]|null>(null),[history,setHistory]=useState<BrokerageRevision[]>([]),[selected,setSelected]=useState<BrokerageSummary|null>(null),[editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[unknown,setUnknown]=useState(false);
 const [reviewReady,setReviewReady]=useState(false);
 const [receipt,setReceipt]=useState<{streamId:string;revision:number}|null>(null);
 const ref=useRef<AbortController|null>(null),lock=useRef(false);
 const writeState=props.writeReview?.state(objectId)??null;
 const writeBlocked=unknown||writeState!==null;
 useEffect(()=>{
  setBusy(false);setItems(null);setHistory([]);setSelected(null);setEditing(false);setError('');setUnknown(false);setReviewReady(false);setReceipt(null);lock.current=false;
  // A fresh object/session scope may automatically read, never submit or acknowledge a write.
  // Leave an in-flight write alone; the manual refresh remains available after it settles.
  if(props.autoLoad&&props.writeReview?.state(objectId)!=='pending')void run({actie:'lezen',objectId,after:null});
  return ()=>{ref.current?.abort();ref.current=null;lock.current=false;};
 },[client,objectId,props.autoLoad]);
 async function run(c:BrokerageCommand){
  if(lock.current||(c.actie==='registreren'&&(props.readOnly||unknown||props.writeReview?.state(objectId))))return;
  if(c.actie==='registreren'){setReviewReady(false);setReceipt(null);}
  lock.current=true;const ctrl=new AbortController();ref.current=ctrl;setBusy(true);setError('');
  try{
   const r=validateBrokerageResult(c,await client(c,ctrl.signal));if(ctrl.signal.aborted)return;
   if(r.actie==='lezen'){setItems(r.items);setUnknown(false);setReviewReady(props.writeReview?.state(objectId)==='uncertain');}
   if(r.actie==='historie'){setHistory(r.items);setEditing(true);}
   if(r.actie==='registreren'){
    setEditing(false);setSelected(null);setHistory([]);setItems(null);
    const list={actie:'lezen' as const,objectId,after:null};const next=validateBrokerageResult(list,await client(list,ctrl.signal));if(ctrl.signal.aborted)return;
     if(c.actie!=='registreren'||next.actie!=='lezen')throw Error('Registratie niet bevestigd');
     // A short first page must include the saved stream. A full page can
     // legitimately omit it; follow the cursor until found, bounded to 20 pages.
     let page=next.items,match=page.find(s=>s.id===r.streamId),pages=1;
     while(!match&&page.length===50&&pages<20&&page[49].id<r.streamId){
      const command={...list,after:page[49].id};
      const result=validateBrokerageResult(command,await client(command,ctrl.signal));
      if(ctrl.signal.aborted)return;
      if(result.actie!=='lezen')throw Error('Registratie niet bevestigd');
      page=result.items;match=page.find(s=>s.id===r.streamId);pages++;
     }
     if(!match||match.revision!==r.revision||match.payer_id!==c.payerId||match.payer_side!==c.side||match.status!==c.payload.status||match.bito_share_bp!==c.payload.bito_share_bp)throw Error('Opgeslagen afspraak niet gevonden');
     setItems(next.items);setReceipt({streamId:r.streamId,revision:r.revision});
   }
  }catch{if(!ctrl.signal.aborted){setError(c.actie==='registreren'?'Registratie of nacontrole niet bevestigd. Vernieuw eerst; niet opnieuw indienen.':'Commerciële afspraken niet beschikbaar.');if(c.actie==='registreren'){setUnknown(true);setEditing(false);setItems(null);setSelected(null);setHistory([]);}}}
  finally{if(ref.current===ctrl){lock.current=false;setBusy(false);}}
 }
 function load(after:string|null){setReceipt(null);setEditing(false);setHistory([]);setSelected(null);void run({actie:'lezen',objectId,after});}
 function open(s:BrokerageSummary,before:number|null=null){setSelected(s);setHistory([]);setEditing(false);void run({actie:'historie',objectId,streamId:s.id,before});}
 const current=selected&&history[0]?.revision===selected.revision?history[0]:null;
 return <section className="rounded-md border p-3 space-y-3 min-w-0" aria-label="Commerciële afspraken">
  <h3 className="font-semibold">Commerciële afspraken</h3><p className="text-xs text-muted-foreground">Afzonderlijk van feeprognose, facturering en omzet. Geen automatische boeking.</p>
  <div className="flex gap-2 flex-wrap"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>load(null)}>{items?'Vernieuwen':'Afspraken laden'}</Button>{items&&!writeBlocked&&!props.readOnly&&<Button type="button" size="sm" disabled={busy} onClick={()=>{setSelected(null);setHistory([]);setEditing(true);}}>Nieuwe afspraak</Button>}</div>
  {writeState==='pending'&&<p role="status" className="text-sm">Eerdere registratie nog in behandeling. Laad de afspraken opnieuw zodra deze is afgerond.</p>}
  {writeState==='uncertain'&&<div role="alert" className="space-y-2 text-sm"><p>Uitkomst van eerdere registratie onzeker. Laad de afspraken opnieuw en controleer de versiehistorie voordat je verdergaat. Dien niet zomaar dezelfde afspraak opnieuw in.</p>{reviewReady&&items&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{if(props.writeReview?.acknowledge(objectId)){setReviewReady(false);setUnknown(false);}}}>Eerdere registratie gecontroleerd</Button>}</div>}
  {busy&&<p role="status">Commerciële afspraken verwerken…</p>}{error&&<p role="alert" className="text-sm">{error}</p>}
  {receipt&&<p role="status" className="text-xs break-all">Registratie teruggelezen: versie {receipt.revision} · referentie {receipt.streamId}</p>}
  {items?.length===0&&<p className="text-sm">Geen afspraken geregistreerd.</p>}
  {items?.map(s=><div key={s.id} className="border-t pt-2 space-y-1 text-sm"><p className="font-medium">{scopeLabel(props.relations,s.payer_id)} · {s.payer_side} · {statusLabels[s.status]}</p><p>Versie {s.revision} · Totale fee {money(s.gross_cents)} · Bito {money(brokerageRoundedShare(s.gross_cents,s.bito_share_bp))} excl. btw</p><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>open(s)}>Bekijk afspraak en historie</Button></div>)}
  {items?.length===50&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>load(items[49].id)}>Volgende afspraken</Button>}
  {selected&&history.length>0&&<div className="space-y-2"><h4 className="font-medium text-sm">Versiehistorie</h4>{history.map(r=><details key={r.revision} className="border rounded-md p-2 text-sm"><summary>v{r.revision} · {statusLabels[r.status]} · {money(r.gross_cents)} excl. btw</summary><p>{r.basis_description} · Bito {fmt(r.bito_share_bp)}%</p><p>Reden: {r.change_reason}</p><p className="break-all text-xs">Vastgelegd door {r.created_by} · {r.created_at}</p>{r.exact_terms&&<p className="whitespace-pre-wrap break-words">{r.exact_terms}</p>}{r.evidence_reference&&<p className="break-words">Bewijs: {r.evidence_reference}</p>}{r.partner_allocations.map(a=><p key={a.relationId}>{scopeLabel(props.relations,a.relationId)}: {fmt(a.shareBp)}%</p>)}</details>)}
   {history.length===50&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>open(selected,history[49].revision)}>Oudere versies</Button>}
   {!current&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>open(selected)}>Terug naar nieuwste versie</Button>}
  </div>}
  {editing&&(!selected||current)&&!writeBlocked&&!props.readOnly&&<Editor key={selected?selected.id+':'+selected.revision:'new'} scope={props} summary={selected} current={current} busy={busy} onSave={c=>void run(c)} onCancel={()=>setEditing(false)}/>}
 </section>;
}
function scopeLabel(choices:readonly BrokerageChoice[],id:string){return choices.find(c=>c.id===id)?.label??id;}
