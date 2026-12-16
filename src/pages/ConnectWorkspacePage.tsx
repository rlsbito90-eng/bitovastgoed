import {lazy,Suspense,useMemo,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {Network,LayoutDashboard,Building2,Users,MessageSquare,FileSignature,ShieldCheck,FileText,Settings,UserRound,ArrowLeft,ArrowUpRight,Search} from 'lucide-react';
import ConnectSellerFollowup from '@/components/portal/ConnectSellerFollowup';
import {sellerFollowupAllowed,sellerFollowupTarget,sellerIntakeTarget,sellerAccountsTarget,sellerAccountsHref,sellerIntakeHref,sellerFollowupHref} from '@/lib/portal/sellerFollowupNavigation';
import {useConnectDashboardMetrics} from '@/lib/portal/connectDashboardMetrics';
import ConnectDashboardSelection from '@/components/portal/ConnectDashboardSelection';
import {dashboardDrillMetric} from '@/lib/portal/connectDashboardSummary';
import ConnectManagementOverview from '@/components/portal/ConnectManagementOverview';
import {useAuth} from '@/hooks/useAuth';
import {useDataStore} from '@/hooks/useDataStore';
import {IS_OFFLINE_PREVIEW} from '@/lib/auth/offlinePreview';
import {getRelatieNaamCompact} from '@/lib/relatieNaam';
import {connectAccess,connectSections,connectSection,connectScope,connectHref,type ConnectSection} from '@/lib/portal/connectNavigation';
const Publication=lazy(()=>import('@/components/portal/ConnectPublicatieTab'));
const Reactions=lazy(()=>import('@/components/portal/ConnectInterestFollowup'));
const History=lazy(()=>import('@/components/portal/ConnectAgreementHistory'));
const RelationHistory=lazy(()=>import('@/components/portal/ConnectRelationAgreements'));
const Accounts=lazy(()=>import('@/components/portal/ConnectAccountAdmin'));
const Documents=lazy(()=>import('@/components/portal/ConnectTemplateAdmin'));
const icons={overzicht:LayoutDashboard,publicaties:Building2,investeerders:Users,verkopers:UserRound,reacties:MessageSquare,mandaten:FileSignature,akkoorden:ShieldCheck,documenten:FileText,instellingen:Settings};
const pending=<p role="status" className="p-4 text-sm text-muted-foreground">Werkruimte laden…</p>;
type Choice={id:string;label:string;detail?:string};
function ScopePicker({choices,selected,kind,onSelect,loading}:{choices:Choice[];selected:string|null;kind:'object'|'relatie';onSelect:(id:string)=>void;loading:boolean}){
 const [search,setSearch]=useState('');const current=choices.find(x=>x.id===selected);
 const matches=useMemo(()=>choices.filter(x=>(x.label+' '+(x.detail??'')).toLocaleLowerCase('nl-NL').includes(search.trim().toLocaleLowerCase('nl-NL'))).slice(0,60),[choices,search]);
 return <section className="rounded-xl border bg-card p-3 sm:p-4 space-y-3" aria-label={kind==='object'?'Object selecteren':'Relatie selecteren'}>
 {current?<div className="flex flex-wrap items-center gap-2 justify-between"><div className="min-w-0"><p className="text-xs text-muted-foreground">Geselecteerd {kind}</p><p className="font-semibold break-words">{current.label}</p>{current.detail&&<p className="text-xs text-muted-foreground">{current.detail}</p>}</div><button type="button" className="text-sm underline" onClick={()=>onSelect('')}>Andere kiezen</button></div>:<>
 <label className="flex items-center gap-2 text-sm font-medium"><Search className="h-4 w-4"/>Zoek {kind}<input className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2" value={search} onChange={e=>setSearch(e.target.value)} placeholder={kind==='object'?'Titel, adres of plaats':'Naam of bedrijfsnaam'}/></label>
 {loading?<p role="status" className="text-sm text-muted-foreground">CRM-dossiers laden…</p>:<div className="max-h-64 overflow-auto divide-y">{matches.map(x=><button type="button" key={x.id} onClick={()=>onSelect(x.id)} className="block w-full text-left px-2 py-2 hover:bg-muted rounded"><span className="block text-sm font-medium break-words">{x.label}</span>{x.detail&&<span className="block text-xs text-muted-foreground">{x.detail}</span>}</button>)}{!matches.length&&<p className="p-2 text-sm text-muted-foreground">Geen dossiers gevonden.</p>}</div>}
 {choices.length>60&&!loading&&<p className="text-xs text-muted-foreground">Maximaal 60 zoekresultaten tegelijk. Zoek gerichter om andere dossiers te vinden.</p>}
 {selected&&!current&&!loading&&<p role="alert" className="text-sm text-muted-foreground">Het gekozen dossier is niet beschikbaar binnen je huidige CRM-toegang.</p>}</>}
 </section>;
}
export default function ConnectWorkspacePage(){
 const auth=useAuth(),store=useDataStore(),location=useLocation(),navigate=useNavigate();
 const access=connectAccess(auth,IS_OFFLINE_PREVIEW),sections=connectSections(access),section=connectSection(location.pathname),def=sections.find(s=>s.id===section),scope=connectScope(location.search);
 const overviewActive=section==='overzicht'&&!!def;
 const dashboard=useConnectDashboardMetrics({userId:overviewActive?auth.user?.id??null:null,accounts:overviewActive&&access.accounts,seller:overviewActive&&!!access.seller});
 const objects=useMemo(()=>store.objecten.filter(o=>!o.softDeletedAt).map(o=>({id:o.id,label:o.titel||o.adres||'Object zonder titel',detail:[o.adres,o.plaats,o.isArchived?'Gearchiveerd':null].filter(Boolean).join(' · ')})).sort((a,b)=>a.label.localeCompare(b.label,'nl')),[store.objecten]);
 const relations=useMemo(()=>store.relaties.map(r=>({id:r.id,label:getRelatieNaamCompact(r,store.contactpersonen)})).sort((a,b)=>a.label.localeCompare(b.label,'nl')),[store.relaties,store.contactpersonen]);
 const relationMode=section==='akkoorden'&&access.templates&&(!access.publication||scope.agreementMode==='relatie');
 const objectMode=def?.scope==='object'||section==='akkoorden'&&!relationMode;
 const objectId=objects.some(o=>o.id===scope.objectId)?scope.objectId:null,relationId=relations.some(r=>r.id===scope.relationId)?scope.relationId:null;
 const href=(s:ConnectSection)=>connectHref(s,{...scope,search:location.search});
 if(auth.loading)return pending;
 if(!def||!sections.length)return <div className="p-6"><h1 className="text-xl font-semibold">Bito Connect</h1><p className="mt-2 text-sm text-muted-foreground">Deze werkruimte is niet beschikbaar voor je huidige toegang.</p><Link className="text-primary underline" to="/">Terug naar dashboard</Link></div>;
 const Icon=icons[def.id];
 const query=new URLSearchParams(location.search),filters=query.getAll('dashboardFilter'),parsed=dashboardDrillMetric.safeParse(filters.length===1?filters[0]:null);
 const drill=access.seller&&parsed.success&&(section==='publicaties'?parsed.data.startsWith('objects'):section==='reacties'?['interest','viewings','bids'].includes(parsed.data):section==='documenten'?parsed.data==='legal':false)?parsed.data:null;
 const templateKeys=query.getAll('template'),templateKey=templateKeys.length===1&&/^[a-z][a-z0-9_]{0,79}$/.test(templateKeys[0])?templateKeys[0]:null;
 const showDrill=!!drill&&(drill==='legal'?!templateKey:!objectId);
 const drillHref=(key:string)=>{const p=new URLSearchParams(location.search);p.delete('dashboardFilter');if(drill==='legal'){p.set('template',key);return connectHref('documenten',{search:p.toString()})}if(drill==='interest'||drill==='viewings')p.set('connectOpen','1');return connectHref(section!,{objectId:key,search:p.toString()})};
 const sellerTarget=sellerFollowupTarget(location.search),sellerAllowed=sellerFollowupAllowed(auth,IS_OFFLINE_PREVIEW,access.admin);
 const sellerMode=sellerTarget.inbox?'inbox':sellerIntakeTarget(location.search)?'intakes':'accounts';
 return <div className="mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6 space-y-5" data-testid="connect-workspace">
  <header className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><span className="inline-flex items-center gap-2 text-sm font-semibold text-primary"><Network className="h-5 w-5"/>Bito Connect</span><Link to="/" className="text-sm text-muted-foreground inline-flex gap-1 items-center"><ArrowLeft className="h-4 w-4"/>CRM-dashboard</Link></div><div className="flex gap-3 items-center"><Icon className="h-7 w-7 shrink-0 text-muted-foreground"/><div><h1 className="text-2xl font-semibold tracking-tight">{def.label}</h1><p className="text-sm text-muted-foreground">{def.description}</p></div></div></header>
  <nav aria-label="Connect werkruimtes" className="flex gap-1 overflow-x-auto border-b pb-2">{sections.map(s=><Link key={s.id} aria-current={s.id===section?'page':undefined} className={'shrink-0 rounded-md px-3 py-2 text-sm '+(s.id===section?'bg-primary text-primary-foreground font-medium':'text-muted-foreground hover:bg-muted')} to={href(s.id)}>{s.label}</Link>)}</nav>
  {section==='overzicht'&&<ConnectManagementOverview modules={sections.filter((s):s is Exclude<typeof s,{id:'overzicht'}>=>s.id!=='overzicht')} admin={access.admin} dashboard={dashboard} link={(action,children,className)=>{if(action.module==='verkopers')return <Link className={className} to={action.sellerTab==='intakes'?sellerIntakeHref()+(action.pendingOnly?'&pending=1':''):action.sellerTab==='inbox'?sellerFollowupHref()+(action.pendingOnly?'&reply=1':''):sellerAccountsHref()+(action.sellerFilter?'?sellerFilter='+action.sellerFilter:'')}>{children}</Link>;const search=new URLSearchParams();if(action.dashboardFilter&&access.seller)search.set('dashboardFilter',action.dashboardFilter);if(action.investorFilter)search.set('accountStatus',action.investorFilter);if(action.reaction){search.set('connectReactie',action.reaction);if(action.unassigned)search.set('connectZonderTaak','1');else search.delete('connectZonderTaak');}return <Link className={className} to={connectHref(action.module,{search:search.toString()})}>{children}</Link>}}/>}
  {section==='akkoorden'&&access.publication&&access.templates&&<div className="flex gap-2" aria-label="Akkoorden op dossier"><Link aria-current={!relationMode?'page':undefined} className="rounded border px-3 py-2 text-sm" to={connectHref('akkoorden',{...scope,agreementMode:'object'})}>Per object</Link><Link aria-current={relationMode?'page':undefined} className="rounded border px-3 py-2 text-sm" to={connectHref('akkoorden',{...scope,agreementMode:'relatie'})}>Per relatie</Link></div>}
  {showDrill&&drill&&<ConnectDashboardSelection key={auth.user?.id+':'+drill} metric={drill} objects={objects} loadingObjects={store.loading} href={drillHref} clearHref={connectHref(section!)}/>}
  {objectMode&&!showDrill&&<><ScopePicker key="object" choices={objects} selected={scope.objectId} kind="object" loading={store.loading} onSelect={id=>navigate(connectHref(def.id,{objectId:id,search:location.search}))}/>{objectId&&<Link className="inline-flex items-center gap-1 text-sm text-primary underline" to={'/objecten/'+objectId}>Open CRM-objectdossier <ArrowUpRight className="h-4 w-4"/></Link>}</>}
  {relationMode&&<><ScopePicker key="relation" choices={relations} selected={scope.relationId} kind="relatie" loading={store.loading} onSelect={id=>navigate(connectHref('akkoorden',{relationId:id,agreementMode:'relatie',objectId:scope.objectId}))}/>{relationId&&<Link className="inline-flex items-center gap-1 text-sm text-primary underline" to={'/relaties/'+relationId}>Open CRM-relatiedossier <ArrowUpRight className="h-4 w-4"/></Link>}</>}
  <Suspense fallback={pending}>
   {section==='publicaties'&&objectId&&<Publication key={auth.user?.id+':'+objectId+':publicatie'} objectId={objectId}/>}
   {section==='mandaten'&&objectId&&<Publication key={auth.user?.id+':'+objectId+':mandaat'} objectId={objectId} onderdeel="mandaat"/>}
   {section==='reacties'&&objectId&&<Reactions key={auth.user?.id+':'+objectId} objectId={objectId} routeFilters/>}
   {section==='akkoorden'&&!relationMode&&objectId&&<History key={auth.user?.id+':'+objectId} objectId={objectId}/>}
   {section==='akkoorden'&&relationMode&&relationId&&<RelationHistory key={auth.user?.id+':'+relationId} relationId={relationId}/>}
   {section==='investeerders'&&<div className="rounded-xl border bg-card p-4"><Accounts/></div>}
   {section==='documenten'&&!showDrill&&<div className="rounded-xl border bg-card p-4"><Documents initialKey={templateKey}/></div>}
  </Suspense>
  {section==='verkopers'&&sellerAllowed&&<><nav className="flex flex-wrap gap-2" aria-label="Verkoperswerkruimtes">{([{id:'accounts',label:'Registraties en accounts',href:sellerAccountsHref()},{id:'intakes',label:'Vastgoedaanmeldingen',href:sellerIntakeHref()},{id:'inbox',label:'Berichteninbox',href:sellerFollowupHref()}] as const).map(t=><Link key={t.id} aria-current={sellerMode===t.id?'page':undefined} className={'rounded-md border px-3 py-2 text-sm '+(sellerMode===t.id?'bg-primary text-primary-foreground':'bg-card hover:bg-muted')} to={t.href}>{t.label}</Link>)}</nav><ConnectSellerFollowup key={sellerMode+':'+location.search} mode={sellerMode} releaseId={sellerTarget.releaseId}/></>}
  {section==='instellingen'&&sellerAccountsTarget(location.search)&&sellerAllowed&&<ConnectSellerFollowup mode="accounts"/>}
  {section==='instellingen'&&sellerTarget.inbox&&sellerAllowed&&<ConnectSellerFollowup mode="inbox" releaseId={sellerTarget.releaseId}/>}
  {section==='instellingen'&&sellerIntakeTarget(location.search)&&sellerAllowed&&<ConnectSellerFollowup mode="intakes"/>}
  {section==='instellingen'&&<div className="rounded-xl border bg-card p-4 space-y-3"><h2 className="font-semibold">Platformbeheer</h2><p className="text-sm text-muted-foreground">Interne toegang, juridische voorwaarden en externe vrijgave zijn afzonderlijke controles. Deze pagina kan externe toegang niet inschakelen.</p>{sellerAllowed&&<Link className="block text-sm text-primary underline" to={sellerAccountsHref()}>Verkopersaccounts en verkoopdossiers beheren</Link>}{access.accounts&&<Link className="block text-sm text-primary underline" to={href('investeerders')}>Investeerders en contacttoegang beheren</Link>}{access.templates&&<Link className="block text-sm text-primary underline" to={href('documenten')}>Documentversies en platformvoorwaarden bekijken</Link>}</div>}
 </div>;
}
