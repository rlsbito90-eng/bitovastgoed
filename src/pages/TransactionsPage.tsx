import { useEffect,useState } from 'react';
import type { ReactNode } from 'react';
import { Link,useParams,useSearchParams } from 'react-router-dom';
import { ArrowLeft,RefreshCw,AlertCircle } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { useAuth } from '@/hooks/useAuth';
import TransactionFollowupPreview from '@/components/transacties/TransactionFollowupPreview';
import TransactionStartPage from '@/components/transacties/TransactionStartPage';
import TransactionActionPanel,{type OperatorSelection} from '@/components/transacties/TransactionActionPanel';
import { useTransactionList,useTransactionSnapshot } from '@/lib/transacties/api';
import { dateLabel,money,textLabel,statusLabel,roleLabels,phaseLabels,phaseOrder,dispositionLabels,type TransactionSnapshot,type TransactionRow } from '@/lib/transacties/contract';

const tabs=['Overzicht','Ondertekening','Closing','Financieel','Documenten','Tijdlijn'] as const;
type Tab=typeof tabs[number];
function Section({title,children}:{title:string;children:ReactNode}){return <section className="section-card p-4 sm:p-5 space-y-3"><h2 className="section-title">{title}</h2>{children}</section>;}
function Field({label,value}:{label:string;value:ReactNode}){return <div className="min-w-0"><p className="field-label">{label}</p><p className="field-value mt-1 break-words">{value}</p></div>;}
function Grid({children}:{children:ReactNode}){return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;}
function Rows({rows,children,empty='Geen gegevens geregistreerd.'}:{rows:TransactionRow[];children:(row:TransactionRow)=>ReactNode;empty?:string}){
 return rows.length?<div className="divide-y divide-border">{rows.map((row,i)=><div key={String(row.id??row.revision??row.slot??i)} className="py-3 first:pt-0 last:pb-0">{children(row)}</div>)}</div>:<p className="text-sm text-muted-foreground">{empty}</p>;
}
function Notice({kind}:{kind:string}){const message:Record<string,string>={loading:'Transacties worden opgehaald…',disabled:'Transactiebeheer is nog niet vrijgegeven.',forbidden:'Je hebt geen toegang tot dit transactiedossier.',unavailable:'De transactieserver is nog niet beschikbaar.',error:'De transactiedata kon niet veilig worden geladen. Probeer opnieuw.'};return <div role="status" className="section-card p-5 flex items-center gap-3 text-sm text-muted-foreground"><AlertCircle className="h-5 w-5 shrink-0"/>{message[kind]??message.error}</div>;}
function Refresh({onClick,disabled=false}:{onClick:()=>void;disabled?:boolean}){return <button disabled={disabled} onClick={onClick} className="inline-flex items-center gap-2 border border-border rounded-md px-3 py-2 text-sm hover:bg-muted"><RefreshCw className="h-4 w-4"/> Vernieuwen</button>;}
function Finance({data}:{data:TransactionSnapshot['financial']}){return <Grid><Field label="Verwacht excl. btw" value={money(data.forecast_ex_vat)}/><Field label="Overeengekomen excl. btw" value={money(data.agreed_ex_vat)}/><Field label="Verschuldigd excl. btw" value={money(data.due_ex_vat)}/><Field label="Gefactureerd excl. btw" value={money(data.issued_ex_vat)}/><Field label="Ontvangen incl. btw" value={money(data.received_gross)}/><Field label="Openstaand incl. btw" value={money(data.open_invoiced_gross)}/><Field label="Eigen courtage excl. btw" value={money(data.own_ex_vat)}/><Field label="Eerstvolgende factuurdeadline" value={dateLabel(data.earliest_open_invoice_due_date)}/></Grid>;}
function ListPage(){
 const [params,setParams]=useSearchParams();const [refresh,setRefresh]=useState(0);const q=params.get('q')??'';const [search,setSearch]=useState(q);
 useEffect(()=>setSearch(q),[q]);
 const query=new URLSearchParams();for(const k of ['object_id','deal_id','cursor','phase','q']){const v=params.get(k);if(v)query.set(k,v);}
 const result=useTransactionList(query.toString(),refresh);
 const filter=params.get('phase')??'';
 const filtered=result.kind==='ready'?result.data.items:[];
 const setFilter=(key:'phase'|'q',value:string)=>{const next=new URLSearchParams(params);value?next.set(key,value):next.delete(key);next.delete('cursor');setParams(next);};
 return <div className="page-shell-detail space-y-4">
  <PageHeader title="Transacties" subtitle="Van commerciële overeenstemming tot financiële afronding" actions={<Refresh onClick={()=>setRefresh(x=>x+1)}/>}/>
  <form className="flex flex-col sm:flex-row gap-2" onSubmit={e=>{e.preventDefault();setFilter('q',search.trim());}}>
   <input aria-label="Zoek op object" maxLength={100} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Zoek op object of adres…" className="h-10 rounded-md border border-border bg-background px-3 text-sm flex-1"/>
   <button type="submit" className="border rounded-md px-3 py-2 text-sm">Zoeken</button>
   <select aria-label="Transactiefase" value={filter} onChange={e=>setFilter('phase',e.target.value)} className="h-10 rounded-md border border-border bg-background px-3 text-sm"><option value="">Alle fasen</option>{phaseOrder.map(p=><option key={p} value={p}>{phaseLabels[p]}</option>)}</select>
   {(params.has('object_id')||params.has('deal_id'))&&<Link className="text-sm self-center underline" to="/transacties">Alle dossiers</Link>}
  </form>
  {result.kind!=='ready'?<Notice kind={result.kind}/>:<>
  <Section title={filtered.length+' dossiers op deze pagina'}>
   {filtered.length===0?<p className="text-sm text-muted-foreground">Geen transacties voor deze selectie.</p>:<div className="divide-y divide-border">{filtered.map(t=><Link key={t.transaction_id} to={'/transacties/'+t.transaction_id} className="block rounded-md py-3 hover:bg-muted/50"><div className="flex flex-wrap justify-between gap-2"><p className="font-medium text-foreground">{t.object_name}</p><span className="text-sm text-muted-foreground">{phaseLabels[t.phase]} · {dispositionLabels[t.disposition]}</span></div><div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2"><Field label="Koopsom" value={money(t.purchase_price)}/><Field label="Overeengekomen courtage" value={money(t.financial.agreed_ex_vat)}/><Field label="Openstaande facturen" value={money(t.financial.open_invoiced_gross)}/><Field label="Levering" value={dateLabel(t.confirmed_delivery_date??t.contractual_delivery_date)}/></div></Link>)}</div>}
   {result.data.next_cursor&&<button className="border rounded-md px-3 py-2 text-sm" onClick={()=>{const next=new URLSearchParams(params);next.set('cursor',result.data.next_cursor!);setParams(next);}}>Volgende pagina</button>}
   {params.has('cursor')&&<button className="border rounded-md px-3 py-2 text-sm ml-2" onClick={()=>{const next=new URLSearchParams(params);next.delete('cursor');setParams(next);}}>Eerste pagina</button>}
  </Section></>}
 </div>;
}
function Dossier({id}:{id:string}){
 const [tab,setTab]=useState<Tab>('Overzicht');const [refresh,setRefresh]=useState(0);const [selection,setSelection]=useState<OperatorSelection|null>(null);const result=useTransactionSnapshot(id,refresh);
 const {session}=useAuth();const revision=result.kind==='ready'?result.data.transaction.revision:null;
 useEffect(()=>setSelection(null),[session?.access_token,revision]);
 if(result.kind!=='ready')return <div className="page-shell-detail space-y-4"><Link to="/transacties" className="text-sm text-muted-foreground">← Transacties</Link><Notice kind={result.kind}/><Refresh onClick={()=>setRefresh(x=>x+1)}/></div>;
 const d=result.data;const s=d.status;
 const refreshDossier=()=>{setSelection(null);setRefresh(x=>x+1);};
 const action=(item:OperatorSelection,caption:string)=>d.capabilities.can_write?<button type="button" disabled={selection!==null} className="mt-3 border rounded-md px-3 py-2 text-sm disabled:opacity-50" onClick={()=>setSelection(item)}>{caption}</button>:null;
 const current=d.contracts.find(c=>['draft','sent','signed'].includes(String(c.status)));
 return <div className="page-shell-detail space-y-4">
 <Link to="/transacties" className="inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4"/> Transacties</Link>
 <PageHeader title="Transactiedossier" subtitle={phaseLabels[s.phase]+' · '+dispositionLabels[s.disposition]} actions={<Refresh disabled={selection!==null} onClick={refreshDossier}/>}/>
 <div className="flex flex-wrap gap-3 text-sm"><Link className="underline" to={'/objecten/'+s.object_id}>Objectdossier</Link><Link className="underline" to={'/deals/'+s.deal_id}>Dealdossier</Link></div>
 {(s.premature_legacy_close||s.authority_review_open||s.closing_review_open)&&<Section title="Openstaande controles">{s.premature_legacy_close&&<p className="text-sm text-destructive">Commerciële status wijkt af van bevestigde levering.</p>}{s.authority_review_open&&<p className="text-sm text-muted-foreground">Tekenbevoegdheid nog niet volledig gecontroleerd.</p>}{s.closing_review_open&&<p className="text-sm text-muted-foreground">Juridische of contractuele aandachtspunten staan open.</p>}</Section>}
 {selection&&d.capabilities.can_write&&<TransactionActionPanel key={selection.action+selection.subjectId+s.revision} transactionId={id} revision={s.revision} selection={selection} onClose={()=>setSelection(null)} onReload={refreshDossier}/>}
 <nav aria-label="Transactiedossier" className="flex gap-1 overflow-x-auto border-b border-border">{tabs.map(t=><button type="button" key={t} aria-current={tab===t?'page':undefined} onClick={()=>setTab(t)} className={'shrink-0 px-3 py-3 text-sm border-b-2 '+(tab===t?'border-primary text-foreground font-medium':'border-transparent text-muted-foreground hover:text-foreground')}>{t}</button>)}</nav>
 {tab==='Overzicht'&&<>
 <TransactionFollowupPreview snapshot={d}/>
 <Section title="Voortgang"><div className="flex flex-wrap gap-2">{phaseOrder.map((p,i)=><span key={p} className={'rounded-md border px-2 py-1 text-xs '+(p===s.phase?'border-primary text-foreground font-medium':i<phaseOrder.indexOf(s.phase)?'text-muted-foreground bg-muted/40':'text-muted-foreground')}>{phaseLabels[p]}</span>)}</div><Grid><Field label="Koopsom" value={money(d.transaction.purchase_price)}/><Field label="Onroerend" value={money(d.transaction.real_estate_price)}/><Field label="Roerend" value={money(d.transaction.movable_price)}/><Field label="Levering uiterlijk" value={dateLabel(s.contractual_delivery_date)}/><Field label="Notarieel geleverd" value={dateLabel(s.delivered_at)}/><Field label="Financieel afgerond" value={dateLabel(s.financial_closed_at)}/></Grid></Section>
 <Section title="Partijen"><Rows rows={d.parties}>{p=><><Grid><Field label={roleLabels[String(p.role)]??'Partij'} value={textLabel(p.legal_name)}/><Field label="Hoedanigheid" value={p.capacity==='legal_entity'?'Rechtspersoon':p.capacity==='natural_person'?'Natuurlijk persoon':'Onbekend'}/><Field label="Identiteit gecontroleerd" value={dateLabel(p.identity_verified_at)}/></Grid>{!p.identity_verified_at&&action({action:'verify_party',subjectId:String(p.id),label:textLabel(p.legal_name)},'Identiteit bevestigd')}</>}</Rows></Section>
 <Section title="Opvolging"><Rows rows={d.followups}>{f=><Grid><Field label="Actie" value={textLabel(f.label)}/><Field label="Deadline" value={dateLabel(f.due_date)}/><Field label="Status" value={statusLabel(f.state)}/></Grid>}</Rows></Section>
 </>}
 {tab==='Ondertekening'&&<>
 <Section title="Actuele overeenkomst"><Grid><Field label="Versie" value={current?'Versie '+String(current.version):'—'}/><Field label="Handtekeningen" value={s.confirmed_signatures+' van '+s.required_signatures}/><Field label="Verzonden" value={dateLabel(current?.sent_at)}/><Field label="Uiterlijke ondertekening" value={dateLabel(current?.signature_deadline??current?.signature_deadline_date)}/></Grid></Section>
 <Section title="Ondertekenaars"><Rows rows={d.signers.filter(x=>x.contract_id===current?.id)}>{x=><Grid><Field label="Ondertekenaar" value={textLabel(x.name)}/><Field label="Volgorde" value={String(x.signing_order??'—')}/><Field label="Status" value={statusLabel(x.status)}/><Field label="Tekenbevoegdheid" value={statusLabel(x.authority_status)}/><Field label="Deadline" value={dateLabel(x.deadline??x.deadline_date)}/><Field label="Ondertekend" value={dateLabel(x.signed_at)}/></Grid>}</Rows></Section>
 <Section title="Versiehistorie"><Rows rows={d.contracts}>{c=><Grid><Field label="Versie" value={'Versie '+String(c.version)}/><Field label="Status" value={statusLabel(c.status)}/><Field label="Verzonden" value={dateLabel(c.sent_at)}/><Field label="Ondertekend" value={dateLabel(c.signed_at)}/></Grid>}</Rows></Section>
 </>}
 {tab==='Closing'&&<>
 <Section title="Notaris en levering"><Grid><Field label="Notaris" value={textLabel(d.parties.find(p=>p.id===d.closing?.notary_party_id)?.legal_name)}/><Field label="Contactpersoon" value={textLabel(d.closing?.notary_contact_name)}/><Field label="Kennisgeving" value={dateLabel(d.closing?.notified_at??d.closing?.notified_date)}/><Field label="Ondertekend contract aangeleverd" value={dateLabel(d.closing?.signed_contract_delivered_at??d.closing?.signed_contract_delivered_date)}/><Field label="Contractuele leverdatum" value={dateLabel(s.contractual_delivery_date)}/><Field label="Beoogde passeerdatum" value={dateLabel(s.target_delivery_date)}/><Field label="Bevestigde passeerdatum" value={dateLabel(d.closing?.confirmed_delivery_at??s.confirmed_delivery_date)}/><Field label="Werkelijke levering" value={dateLabel(s.delivered_at)}/></Grid></Section>
 <Section title="Zekerheden en voorwaarden"><Rows rows={d.conditions}>{x=><><Grid><Field label="Voorwaarde" value={textLabel(x.label)}/><Field label="Toepasselijkheid" value={statusLabel(x.applicability)}/><Field label="Bedrag" value={money(x.amount)}/><Field label="Status" value={statusLabel(x.status)}/></Grid>{x.status==='pending'&&x.applicability!=='not_applicable'&&action({action:'confirm_condition',subjectId:String(x.id),label:textLabel(x.label)},'Voldaan registreren')}</>}</Rows></Section>
 <Section title="Aandachtspunten"><Rows rows={d.issues}>{x=><><Grid><Field label="Aandachtspunt" value={textLabel(x.label)}/><Field label="Toepasselijkheid" value={statusLabel(x.applicability)}/><Field label="Afhandeling" value={x.resolved_at?dateLabel(x.resolved_at):'Open'}/></Grid>{!x.resolved_at&&x.applicability!=='not_applicable'&&action({action:'resolve_issue',subjectId:String(x.id),label:textLabel(x.label)},'Afgehandeld registreren')}</>}</Rows></Section>
 </>}
 {tab==='Financieel'&&<>
 <Section title="Courtageoverzicht"><Finance data={d.financial}/></Section>
 <Section title="Courtageafspraken"><Rows rows={d.fee_agreements}>{x=><Grid><Field label="Betaler" value={textLabel(d.parties.find(p=>p.id===x.payer_party_id)?.legal_name)}/><Field label="Courtage excl. btw" value={money(x.ex_vat)}/><Field label="Overeengekomen" value={dateLabel(x.agreed_at)}/><Field label="Betalingsafspraak" value={textLabel(x.payment_terms)}/></Grid>}</Rows></Section>
 <Section title="Partnervergoedingen"><Rows rows={d.fee_splits}>{x=><Grid><Field label="Partner" value={textLabel(d.parties.find(p=>p.id===x.partner_party_id)?.legal_name)}/><Field label="Vergoeding excl. btw" value={money(x.amount_ex_vat)}/><Field label="Betaald" value={dateLabel(x.paid_at)}/></Grid>}</Rows></Section>
 <Section title="Facturen"><Rows rows={d.invoices}>{x=><Grid><Field label="Factuurnummer" value={textLabel(x.invoice_number)}/><Field label="Type" value={statusLabel(x.kind)}/><Field label="Status" value={statusLabel(x.status)}/><Field label="Excl. btw" value={money(x.ex_vat)}/><Field label="Btw" value={money(x.vat)}/><Field label="Vervaldatum" value={dateLabel(x.due_date)}/></Grid>}</Rows></Section>
 <Section title="Betalingen"><Rows rows={d.payments}>{x=><Grid><Field label="Betaling" value={money(x.amount)}/><Field label="Type" value={statusLabel(x.direction)}/><Field label="Ontvangen" value={dateLabel(x.received_at)}/></Grid>}</Rows></Section>
 </>}
 {tab==='Documenten'&&<Section title="Gekoppelde documenten"><p className="text-sm text-muted-foreground">Documentbestanden worden geopend via het bestaande beveiligde objectdossier. Deze module verleent geen extra bestandsrechten.</p><Rows rows={d.documents}>{x=><Grid><Field label="Documenttype" value={textLabel(x.kind)}/><Field label="Contractversie" value={String(d.contracts.find(c=>c.id===x.contract_id)?.version??'—')}/></Grid>}</Rows><Link className="text-sm underline" to={'/objecten/'+s.object_id}>Naar objectdossier</Link></Section>}
 {tab==='Tijdlijn'&&<Section title="Transactiehistorie"><Rows rows={d.timeline}>{x=><Grid><Field label="Gebeurtenis" value={textLabel(x.action)}/><Field label="Geregistreerd" value={dateLabel(x.occurred_at)}/><Field label="Revisie" value={String(x.revision??'—')}/></Grid>}</Rows></Section>}
 </div>;
}
export default function TransactionsPage(){const {id}=useParams<{id:string}>();const {user}=useAuth();return id==='start'?<TransactionStartPage key={user?.id??'signed-out'}/>:id?<Dossier key={id+':'+(user?.id??'signed-out')} id={id}/>:<ListPage key={user?.id??'signed-out'}/>;}
