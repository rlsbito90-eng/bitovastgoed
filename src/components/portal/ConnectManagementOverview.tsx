import {ArrowUpRight,Building2,Users,MessageSquare,FileSignature,ShieldCheck,FileText,Settings,LockKeyhole,ListChecks} from 'lucide-react';
import type {ReactNode} from 'react';
import './connect-management.css';
type ModuleId='publicaties'|'investeerders'|'reacties'|'mandaten'|'akkoorden'|'documenten'|'instellingen';
export type ManagementModule={id:ModuleId;label:string;description:string};
type Action={label:string;module:ModuleId;reaction?:'interesse'|'bezichtiging'|'bod';unassigned?:boolean};
const icons={publicaties:Building2,investeerders:Users,reacties:MessageSquare,mandaten:FileSignature,akkoorden:ShieldCheck,documenten:FileText,instellingen:Settings};
const actions:Action[]=[
 {label:'Registraties en toegang beoordelen',module:'investeerders'},
 {label:'Nieuwe publicatie voorbereiden',module:'publicaties'},
 {label:'Interesse opvolgen',module:'reacties',reaction:'interesse',unassigned:true},
 {label:'Bezichtigingsverzoeken bekijken',module:'reacties',reaction:'bezichtiging'},
 {label:'Biedingen beoordelen',module:'reacties',reaction:'bod'},
 {label:'Verkopersmandaten controleren',module:'mandaten'},
 {label:'Juridische documenten beoordelen',module:'documenten'}
];
export type ManagementAction=Action;
export type ManagementLink=(action:Action,children:ReactNode,className:string)=>ReactNode;
// Presentation only: permission-filtered module definitions come from the parent CRM.
// No counts from unqueried services, external credentials, or write operations.
export default function ConnectManagementOverview({modules,admin,objectCount,relationCount,loading,link,children}:{modules:readonly ManagementModule[];admin:boolean;objectCount:number;relationCount:number;loading:boolean;link:ManagementLink;children?:ReactNode}){
 const can=(id:ModuleId)=>modules.some(m=>m.id===id);
 const quick=actions.filter(a=>can(a.module));
 return <section className="connect-management" aria-label="Connect beheercentrum">
 <header className="cm-hero"><div><p className="cm-eyebrow">BITO CONNECT / INTERN</p><h2>Beheercentrum</h2><p>Beheer publicaties, accounts, commerciële opvolging en juridische dossiers vanuit één centrale werkruimte.</p></div><div className="cm-identity"><ShieldCheck size={18}/>{admin?'Beheerder':'CRM-medewerker'}</div></header>
 <section className="cm-metrics" aria-label="Beschikbare CRM-dossiers">
 {can('publicaties')&&<article><Building2 size={19}/><span>Objectdossiers in jouw CRM-toegang</span><strong>{loading?'—':objectCount.toLocaleString('nl-NL')}</strong></article>}
 {can('akkoorden')&&<article><Users size={19}/><span>Relatiedossiers in jouw CRM-toegang</span><strong>{loading?'—':relationCount.toLocaleString('nl-NL')}</strong></article>}
 <article><ListChecks size={19}/><span>Beschikbare beheerwerkruimtes</span><strong>{modules.length}</strong></article>
 </section>
 <p className="cm-note">CRM-aantallen zijn geen aantallen actieve publicaties of openstaande aanvragen. Actuele platformstatussen worden in de betreffende werkruimte geladen.</p>
 {quick.length>0&&<section aria-label="Commerciële en operationele opvolging"><h3>Direct naar je werkvoorraad</h3><div className="cm-quick">{quick.map(a=><div key={a.label}>{link(a,<><span>{a.label}</span><ArrowUpRight size={16}/></>,'cm-action')}</div>)}</div></section>}
 <section aria-label="Beheerwerkruimtes"><h3>Alle beheerwerkruimtes</h3><div className="cm-grid">{modules.map(m=>{const I=icons[m.id];return <div key={m.id}>{link({label:m.label,module:m.id},<><div className="cm-card-top"><I size={21}/><ArrowUpRight size={15}/></div><h4>{m.label}</h4><p>{m.description}</p></>,'cm-module')}</div>})}</div></section>
 {admin&&can('instellingen')&&<section className="cm-boundary" aria-label="Verkopersaccounts en vrijgave"><LockKeyhole size={21}/><div><h3>Verkopersaccounts en platformvrijgave</h3><p>Het beheer van afzonderlijke verkopersaccounts en hun dossierrechten is nog niet vrijgegeven. De bestaande verkopersmandaten blijven beschikbaar via de daarvoor bevoegde werkruimte. Externe platformvrijgave kan niet vanuit dit dashboard worden gewijzigd.</p></div></section>}
 {children}
 </section>
}
