import {useDataStore} from '@/hooks/useDataStore';
import {deriveTransactionFollowup,deliveryDecisions} from '@/lib/transacties/followupPolicy';
import {dateLabel,money,type TransactionSnapshot} from '@/lib/transacties/contract';
export default function TransactionFollowupPreview({snapshot}:{snapshot:TransactionSnapshot}){
 const {getObjectById,getDealById,loading}=useDataStore();
 const o=getObjectById(snapshot.status.object_id),d=getDealById(snapshot.status.deal_id);
 const scope=!loading&&o&&d&&d.objectId===o.id?{objectId:o.id,dealId:d.id,objectActive:!o.isArchived&&!o.softDeletedAt&&!['afgevallen','ingetrokken','on_hold'].includes(o.status),dealActive:!d.isArchived&&!d.softDeletedAt&&d.fase!=='afgevallen'}:null;
 const view=deriveTransactionFollowup(snapshot,scope,new Date());
 if(view.state!=='active'||(view.delivery==='none'&&view.payment==='none'))return null;
 const delivery={none:'',scheduled:'Passeerafspraak gepland',due:'Is de notariële levering geslaagd?',needs_schedule:'Leg de bevestigde passeerafspraak vast zodra die bekend is.',review:'Controleer de leveringsdatum en de transactiefase.'}[view.delivery];
 const payment={none:'',unbilled:'Courtage nog te factureren.',outstanding:'Ontvangst courtage opvolgen.',partial:'Een deel is ontvangen; er staat nog een bedrag open.',settled_review:'Controleer of alle financiële verplichtingen zijn voldaan.',review:'Controleer de financiële bron.'}[view.payment];
 return <section className="section-card p-4 sm:p-5 space-y-3" aria-label="Volgende transactieactie">
  <h2 className="section-title">Volgende transactieactie</h2>
  {delivery&&<p className="text-sm">{delivery}{view.deliveryDate?' · '+dateLabel(view.deliveryDate):''}</p>}
  {view.delivery==='due'&&<ul className="space-y-1 text-sm text-muted-foreground">{deliveryDecisions.map(x=><li key={x.id}><strong>{x.label}</strong> — {x.effect}</li>)}</ul>}
  {payment&&<p className="text-sm">{payment} {view.payment==='outstanding'||view.payment==='partial'?'Openstaand incl. btw: '+money(snapshot.financial.open_invoiced_gross):''}</p>}
  {view.invoiceDue.length>0&&<p className="text-xs text-muted-foreground">{view.invoiceDue.length} factuurdeadline(s) bereikt.</p>}
  <p className="text-xs text-muted-foreground">Voorbereide opvolging, alleen lezen. Er worden nog geen taken, pushmeldingen of financiële wijzigingen uitgevoerd.</p>
 </section>;
}
