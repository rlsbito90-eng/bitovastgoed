import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {brokerageRoundedShare} from '@/lib/portal/brokerageMoney';
import {Button} from '@/components/ui/button';
import {useBrokerageReview} from './BrokerageReviewContext';
import {validateBrokerageResult,type BrokerageClient,type BrokerageLinkedItem} from '@/lib/portal/brokerageRegisterContract';
import type {BrokerageChoice} from './BrokerageRegister';
type Scope={scope:'deal'|'bod';targetId:string;objectId:string}|{scope:'relatie';targetId:string;objectId:null};
const money=(c:number)=>(c/100).toLocaleString('nl-NL',{style:'currency',currency:'EUR'});
const statuses={concept:'Concept',voorgesteld:'Voorgesteld',akkoord_gecontroleerd:'Akkoord gecontroleerd',ingetrokken:'Ingetrokken'};
const label=(choices:readonly BrokerageChoice[],id:string)=>choices.find(c=>c.id===id)?.label??id;
export default function BrokerageLinkedPanel(scope:Scope){
 const review=useBrokerageReview();
 if(!review)return null;
 return <Panel key={scope.scope+':'+scope.targetId+':'+scope.objectId} {...scope} client={review.client} relations={review.relations} objects={review.objects}/>;
}
function Panel(props:Scope&{client:BrokerageClient;relations:readonly BrokerageChoice[];objects:readonly BrokerageChoice[]}){
 const {scope,targetId,objectId,client,relations,objects}=props;
 const [rows,setRows]=useState<BrokerageLinkedItem[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const ref=useRef<AbortController|null>(null),lock=useRef(false);
 useEffect(()=>{setRows(null);setBusy(false);setError(false);lock.current=false;return ()=>{ref.current?.abort();ref.current=null;lock.current=false;};},[client]);
 async function load(after:string|null){
  if(lock.current)return;lock.current=true;const c=new AbortController();ref.current=c;setBusy(true);setError(false);setRows(null);
  try{const cmd={actie:'gekoppeld' as const,scope,targetId,objectId,after};const r=validateBrokerageResult(cmd,await client(cmd,c.signal));if(!c.signal.aborted&&r.actie==='gekoppeld')setRows(r.items);}
  catch{if(!c.signal.aborted)setError(true);}finally{if(ref.current===c){lock.current=false;setBusy(false);}}
 }
 return <section className="rounded-md border p-3 space-y-2 min-w-0" aria-label="Gekoppelde commerciële afspraken">
  <div className="flex items-center justify-between gap-2 flex-wrap"><h3 className="text-sm font-semibold">Commerciële afspraken · {scope==='bod'?'dit bod':scope==='deal'?'deze deal':'deze relatie'}</h3><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void load(null)}>{rows?'Vernieuwen':'Afspraken bekijken'}</Button></div>
  <p className="text-xs text-muted-foreground">Alleen expliciet gekoppelde nieuwste registraties. Geen automatische omzet of juridisch oordeel. Beheer in het objectdossier.</p>
  {busy&&<p role="status" className="text-xs">Afspraken laden…</p>}{error&&<p role="alert" className="text-xs">Afspraken niet beschikbaar.</p>}
  {rows?.length===0&&<p className="text-sm">Geen expliciet gekoppelde afspraken.</p>}
  {rows?.map(r=><div key={r.id} className="border-t pt-2 text-sm space-y-1">
   <p className="font-medium">{label(relations,r.payer_id)} · {r.payer_side} · {statuses[r.status]}</p>
   <p>Versie {r.revision} · Totale fee {money(r.gross_cents)} · Bito {money(brokerageRoundedShare(r.gross_cents,r.bito_share_bp))} excl. btw</p>
   {scope==='relatie'&&r.partner_share_bp!==null&&<p>Deze relatie: samenwerkingspartner · {(r.partner_share_bp/100).toLocaleString('nl-NL')}% van de totale courtage</p>}
   <Link className="text-xs underline text-primary" to={'/objecten/'+r.object_id}>Naar objectdossier: {label(objects,r.object_id)}</Link>
  </div>)}
  {rows?.length===50&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void load(rows[49].id)}>Volgende afspraken</Button>}
 </section>;
}
