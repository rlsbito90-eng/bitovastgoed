import {ArrowUpRight,Building2,Users,UserRound,UserPlus,HousePlus,MessageSquare,CalendarDays,Handshake,FileSignature,ShieldCheck,FileText,Settings,LockKeyhole,RefreshCw} from 'lucide-react';
import type {ReactNode} from 'react';
import type {DashboardDrillMetric} from '@/lib/portal/connectDashboardSummary';
import type {DashboardMetricKey,DashboardStatus} from '@/lib/portal/connectDashboardMetrics';
import './connect-management.css';
type ModuleId='publicaties'|'investeerders'|'verkopers'|'reacties'|'mandaten'|'akkoorden'|'documenten'|'instellingen';
export type ManagementModule={id:ModuleId;label:string;description:string};
type Action={label:string;dashboardFilter?:DashboardDrillMetric;pendingOnly?:boolean;sellerFilter?:'pending'|'approved';module:ModuleId;reaction?:'interesse'|'bezichtiging'|'bod';unassigned?:boolean;sellerTab?:'accounts'|'intakes'|'inbox';investorFilter?:'alle'|'goedgekeurd'|'in_beoordeling'};
const icons={publicaties:Building2,investeerders:Users,verkopers:UserRound,reacties:MessageSquare,mandaten:FileSignature,akkoorden:ShieldCheck,documenten:FileText,instellingen:Settings};
const actions:Action[]=[
 {label:'Registraties en toegang beoordelen',module:'investeerders',investorFilter:'in_beoordeling'},
 {label:'Nieuwe publicatie voorbereiden',module:'publicaties'},
 {label:'Interesse opvolgen',module:'reacties',reaction:'interesse',unassigned:true},
 {label:'Bezichtigingsverzoeken bekijken',module:'reacties',reaction:'bezichtiging'},
 {label:'Biedingen beoordelen',module:'reacties',reaction:'bod'},
 {label:'Verkopersmandaten controleren',module:'mandaten'},
 {label:'Juridische documenten beoordelen',module:'documenten'},
 {label:'Verkopersregistraties beoordelen',module:'verkopers',sellerTab:'accounts',sellerFilter:'pending'},
 {label:'Vastgoedaanmeldingen bekijken',module:'verkopers',sellerTab:'intakes'},
 {label:'Berichteninbox openen',module:'verkopers',sellerTab:'inbox'}
];
type MetricAction=Action&{key:DashboardMetricKey;icon:typeof Users};
const work:MetricAction[]=[
 {key:'investorsPending',label:'Nieuwe investeerdersregistraties',module:'investeerders',icon:UserPlus,investorFilter:'in_beoordeling'},
 {key:'sellersPending',label:'Nieuwe verkopersregistraties',module:'verkopers',icon:UserPlus,sellerTab:'accounts',sellerFilter:'pending'},
 {key:'intakes',label:'Vastgoedaanmeldingen te beoordelen',module:'verkopers',icon:HousePlus,sellerTab:'intakes'},
 {key:'interest',label:'Openstaande interesses',module:'reacties',icon:MessageSquare,reaction:'interesse'},
 {key:'viewings',label:'Bezichtigingsverzoeken',module:'reacties',icon:CalendarDays,reaction:'bezichtiging'},
 {key:'bids',label:'Te beoordelen biedingen',module:'reacties',icon:Handshake,reaction:'bod'},
 {key:'messages',label:'Gesprekken te beantwoorden',module:'verkopers',icon:MessageSquare,sellerTab:'inbox'},
 {key:'legal',label:'Documentconcepten zonder beoordeling',module:'documenten',icon:FileText}
];
export type ManagementAction=Action;
export type ManagementLink=(action:Action,children:ReactNode,className:string)=>ReactNode;
// CRM dossier counts are intentionally no longer rendered as platform KPIs.
// Legacy props are accepted only for disconnected preview callers.
export default function ConnectManagementOverview({modules,admin,link,children,dashboard}:{modules:readonly ManagementModule[];admin:boolean;objectCount?:number;relationCount?:number;loading?:boolean;link:ManagementLink;children?:ReactNode;dashboard?:DashboardStatus}){
 const can=(id:ModuleId)=>modules.some(m=>m.id===id);
 const quick=actions.filter(a=>can(a.module));
 const value=(key:DashboardMetricKey)=>dashboard?.metrics[key]===undefined?'—':dashboard.metrics[key]!.toLocaleString('nl-NL');
 const detail=(label:string,key:DashboardMetricKey,action:Action)=>key==='investorsActive'||key==='sellersActive'?<div className="cm-metric-detail"><span>{label}</span><b>{value(key)}</b></div>:link({...action,...(key.startsWith('objects')?{dashboardFilter:key as DashboardDrillMetric}:{})},<><span>{label}</span><b>{value(key)}</b></>,'cm-metric-detail');
 return <section className="connect-management" aria-label="Connect beheercentrum">
 <header className="cm-hero"><div><p className="cm-eyebrow">BITO CONNECT / INTERN</p><h2>Beheercentrum</h2><p>Platformactiviteit, groei en commerciële opvolging vanuit één centrale werkruimte.</p></div><div className="cm-identity"><ShieldCheck size={18}/>{admin?'Beheerder':'CRM-medewerker'}</div></header>
 <section aria-label="Platform in cijfers"><div className="cm-summary-header"><h3>Platform in cijfers</h3>{dashboard&&<button type="button" className="cm-refresh" disabled={dashboard.loading} onClick={dashboard.refresh}><RefreshCw size={15}/> Vernieuwen</button>}</div>
 <div className="cm-metrics cm-platform">
 {can('investeerders')&&<article><Users size={20}/>{link({label:'Investeerders',module:'investeerders',investorFilter:'alle'},<><strong>{value('investors')}</strong><span>Investeerders</span><ArrowUpRight size={14}/></>,'cm-metric-main')}{detail('Goedgekeurd','investorsApproved',{label:'Goedgekeurde investeerders',module:'investeerders',investorFilter:'goedgekeurd'})}{detail('Actieve toegang','investorsActive',{label:'Investeerders met actieve toegang',module:'investeerders',investorFilter:'goedgekeurd'})}{detail('In beoordeling','investorsPending',{label:'Investeerders in beoordeling',module:'investeerders',investorFilter:'in_beoordeling'})}</article>}
 {can('verkopers')&&<article><UserRound size={20}/>{link({label:'Verkopersaccounts',module:'verkopers',sellerTab:'accounts'},<><strong>{value('sellers')}</strong><span>Verkopersregistraties</span><ArrowUpRight size={14}/></>,'cm-metric-main')}{detail('Goedgekeurd','sellersApproved',{label:'Goedgekeurde verkopers',module:'verkopers',sellerTab:'accounts',sellerFilter:'approved'})}{detail('Actieve toegang','sellersActive',{label:'Verkopers met actieve toegang',module:'verkopers',sellerTab:'accounts'})}{detail('Nieuwe registraties','sellersPending',{label:'Nieuwe verkopersregistraties',module:'verkopers',sellerTab:'accounts',sellerFilter:'pending'})}</article>}
 {can('publicaties')&&<article><Building2 size={20}/>{link({label:'Platformobjecten',module:'publicaties',dashboardFilter:'objects'},<><strong>{value('objects')}</strong><span>Platformobjecten</span><ArrowUpRight size={14}/></>,'cm-metric-main')}{detail('Gepubliceerd','objectsPublished',{label:'Gepubliceerde objecten',module:'publicaties'})}{detail('Concept','objectsDraft',{label:'Conceptpublicaties',module:'publicaties'})}{detail('Gepauzeerd','objectsPaused',{label:'Gepauzeerde publicaties',module:'publicaties'})}{detail('Gearchiveerd','objectsArchived',{label:'Gearchiveerde publicaties',module:'publicaties'})}</article>}
 </div>
 <p className="cm-note" role="status">{dashboard?.loading?'Platformgegevens laden…':dashboard?.updatedAt?'Bijgewerkt '+new Date(dashboard.updatedAt).toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'}):'Platformcijfers nog niet beschikbaar.'} · — betekent onbekend of niet volledig beschikbaar, nooit nul. Actieve toegang volgens de database is geen recente inlogactiviteit. Gepubliceerd is de publicatiestatus, niet de externe zichtbaarheid.</p>
 </section>
 <section aria-label="Jouw werkvoorraad"><h3>Jouw werkvoorraad</h3><div className="cm-work">{work.filter(w=>can(w.module)).map(w=>{const I=w.icon;return <div key={w.key}>{link({...w,...(['interest','viewings','bids','legal'].includes(w.key)?{dashboardFilter:w.key as DashboardDrillMetric}:{}),...(['intakes','messages'].includes(w.key)?{pendingOnly:true}:{})},<><I size={18}/><span>{w.label}</span><strong>{value(w.key)}</strong></>,'cm-work-card')}</div>})}</div></section>
 {quick.length>0&&<section aria-label="Commerciële en operationele opvolging"><h3>Direct naar je werkvoorraad</h3><div className="cm-quick">{quick.map(a=><div key={a.label}>{link(a,<><span>{a.label}</span><ArrowUpRight size={16}/></>,'cm-action')}</div>)}</div></section>}
 <section aria-label="Beheerwerkruimtes"><h3>Alle beheerwerkruimtes</h3><div className="cm-grid">{modules.map(m=>{const I=icons[m.id];return <div key={m.id}>{link({label:m.label,module:m.id},<><div className="cm-card-top"><I size={21}/><ArrowUpRight size={15}/></div><h4>{m.label}</h4><p>{m.description}</p></>,'cm-module')}</div>})}</div></section>
 {admin&&can('instellingen')&&<section className="cm-boundary" aria-label="Verkopersaccounts en vrijgave"><LockKeyhole size={21}/><div><h3>Platformtoegang</h3><p>{can('verkopers')?'Intern verkopersbeheer is beschikbaar.':'Het beheer van afzonderlijke verkopersaccounts is nog niet vrijgegeven.'} Externe platformvrijgave kan niet vanuit dit dashboard worden gewijzigd.</p></div></section>}
 {children}
 </section>
}
