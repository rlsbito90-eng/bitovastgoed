import { useEffect,useId,useRef,useState } from 'react';
import { Link,useNavigate,useSearchParams } from 'react-router-dom';
import { ArrowLeft,CheckCircle2,RefreshCw } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { useAuth } from '@/hooks/useAuth';
import { useTransactionStartCandidates,postTransactionStart,TransactionRequestError } from '@/lib/transacties/api';
import { dateLabel,money,transactionIdSchema,type TransactionStartCandidate,type TransactionStartRequest } from '@/lib/transacties/contract';

function CandidateForm({items,onReload}:{items:TransactionStartCandidate[];onReload:()=>void}){
 const {session,isAdmin,loading}=useAuth();
 const navigate=useNavigate();
 const [chosen,setChosen]=useState<string|null>(null);
 const [evidence,setEvidence]=useState('');
 const [status,setStatus]=useState<'editing'|'saving'|'uncertain'|'invalid'|'conflict'|'forbidden'>('editing');
 const pending=useRef<TransactionStartRequest|null>(null);
 const locked=useRef(false),mounted=useRef(true);
 const evidenceId=useId(),group=useId();
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const candidate=items.find(x=>x.bid_id===chosen);
 const saving=status==='saving',uncertain=status==='uncertain',reloadOnly=status==='conflict'||status==='forbidden';
 async function submit(){
  if(locked.current||!isAdmin||loading||!session?.access_token||reloadOnly)return;
  if(!pending.current){
   if(!candidate||!evidence.trim()||evidence.length>1000)return;
   pending.current={bid_id:candidate.bid_id,deal_id:candidate.deal_id,object_id:candidate.object_id,relation_id:candidate.relation_id,amount:candidate.amount,accepted_at:candidate.accepted_at,request_id:crypto.randomUUID(),evidence:evidence.trim()};
  }
  locked.current=true;setStatus('saving');
  try{
   const result=await postTransactionStart(session.access_token,pending.current);
   if(mounted.current)navigate('/transacties/'+result.transaction_id,{replace:true});
  }catch(err){
   if(!mounted.current)return;
   if(err instanceof TransactionRequestError&&err.status===409)setStatus('conflict');
   else if(err instanceof TransactionRequestError&&[401,403].includes(err.status))setStatus('forbidden');
   else if(err instanceof TransactionRequestError&&err.status===400){pending.current=null;setStatus('invalid');}
   else setStatus('uncertain');
  }finally{locked.current=false;}
 }
 return <form className="space-y-4" onSubmit={e=>{e.preventDefault();void submit();}}>
  <section className="section-card p-4 sm:p-5 space-y-3">
   <h2 className="section-title">Geaccepteerd kopersbod selecteren</h2>
   <div role="radiogroup" aria-label="Geaccepteerd kopersbod" className="space-y-2">
    {items.map(item=><label key={item.bid_id} className={'flex items-start gap-3 rounded-lg border p-3 cursor-pointer '+(chosen===item.bid_id?'border-primary bg-primary/5':'border-border')}>
     <input type="radio" name={group} value={item.bid_id} checked={chosen===item.bid_id} disabled={saving||uncertain||reloadOnly} onChange={()=>setChosen(item.bid_id)} className="mt-1 accent-primary"/>
     <span className="flex-1 min-w-0">
      <span className="flex flex-wrap justify-between gap-2"><span className="font-medium break-words">{item.object_name}</span><span className="font-semibold tabular-nums">{money(Number(item.amount))}</span></span>
      <span className="block text-sm text-muted-foreground mt-1">Koperrelatie: {item.buyer_name}</span>
      <span className="block text-sm text-muted-foreground">Geaccepteerd: {dateLabel(item.accepted_at)}</span>
     </span>
    </label>)}
   </div>
  </section>
  {candidate&&<section className="section-card p-4 sm:p-5 space-y-3">
   <h2 className="section-title">Dossierstart bevestigen</h2>
   <p className="text-sm text-muted-foreground">Het geselecteerde bod vormt de basis van het dossier. Er wordt nog geen koopovereenkomst, juridische partijbevestiging, levering of courtage geregistreerd. De bestaande commerciële status blijft ongewijzigd.</p>
   <label htmlFor={evidenceId} className="field-label">Onderbouwing / verwijzing naar de bevestiging</label>
   <textarea id={evidenceId} required maxLength={1000} rows={3} value={evidence} disabled={saving||uncertain||reloadOnly} onChange={e=>setEvidence(e.target.value)} placeholder="Verwijzing naar het bevestigde bod of de overeenstemming" className="w-full rounded-md border border-border bg-background p-3 text-sm"/>
   {status==='invalid'&&<p role="alert" className="text-sm text-destructive">De invoer is niet geaccepteerd. Controleer de selectie en onderbouwing.</p>}
   {status==='conflict'&&<p role="alert" className="text-sm text-destructive">Het bod of de deal is tussentijds gewijzigd, of er bestaat al een ander dossier. Laad de actuele stand.</p>}
   {status==='forbidden'&&<p role="alert" className="text-sm text-destructive">Deze actie is niet toegestaan met je huidige rechten.</p>}
   {uncertain&&<p role="alert" className="text-sm text-muted-foreground">Geen bevestiging van de server ontvangen. Verstuur exact hetzelfde verzoek opnieuw of controleer de actuele transactiedossiers.</p>}
   <div className="flex flex-wrap gap-2">
    {!reloadOnly&&<button type="submit" disabled={saving||loading||!isAdmin||!evidence.trim()} className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm disabled:opacity-50"><CheckCircle2 className="h-4 w-4"/>{saving?'Dossier wordt gestart…':uncertain?'Hetzelfde verzoek opnieuw':'Transactiedossier starten'}</button>}
    {(uncertain||reloadOnly)&&<button type="button" onClick={onReload} className="border rounded-md px-3 py-2 text-sm">Actuele stand laden</button>}
   </div>
  </section>}
 </form>;
}
export default function TransactionStartPage(){
 const [params]=useSearchParams();const dealId=params.get('deal_id')??'';
 const {isAdmin,loading}=useAuth();const [refresh,setRefresh]=useState(0);
 const result=useTransactionStartCandidates(dealId,refresh);
 const valid=transactionIdSchema.safeParse(dealId).success;
 const back=valid?'/transacties?'+new URLSearchParams({deal_id:dealId}).toString():'/transacties';
 return <div className="page-shell-detail space-y-4">
  <Link to={back} className="inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4"/> Transacties</Link>
  <PageHeader title="Transactie starten" subtitle="Van bevestigd kopersbod naar transactiedossier"/>
  {loading?<div className="section-card p-5 text-sm text-muted-foreground" role="status">Toegang wordt gecontroleerd…</div>:!isAdmin?<div className="section-card p-5 text-sm" role="alert">Alleen een beheerder kan een transactiedossier starten.</div>:!valid?<div className="section-card p-5 text-sm" role="alert">Open deze functie vanuit een geldig dealdossier.</div>:result.kind==='loading'?<div className="section-card p-5 text-sm text-muted-foreground" role="status">Geaccepteerde biedingen worden opgehaald…</div>:result.kind!=='ready'?<div className="section-card p-5 space-y-3" role="status"><p className="text-sm text-muted-foreground">De biedingsselectie is niet beschikbaar.</p><button type="button" onClick={()=>setRefresh(x=>x+1)} className="inline-flex items-center gap-2 border rounded-md px-3 py-2 text-sm"><RefreshCw className="h-4 w-4"/> Vernieuwen</button></div>:result.data.items.length===0?<div className="section-card p-5 space-y-3"><p className="text-sm text-muted-foreground">Geen geaccepteerd bod beschikbaar voor een nieuw transactiedossier. Mogelijk is er al een dossier of voldoet de deal niet meer aan de startvoorwaarden.</p><Link to={back} className="text-sm underline">Beschikbare transactiedossiers bekijken</Link></div>:<CandidateForm key={dealId+':'+refresh} items={result.data.items} onReload={()=>setRefresh(x=>x+1)}/>}
 </div>;
}
