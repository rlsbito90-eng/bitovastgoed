import {useEffect,useMemo,useRef,useState} from 'react';
import {progressLabels,type activityProgress} from '../../../portal/activityContract';
import {dateLabel} from '../../../portal/viewingMoments';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {Button} from '@/components/ui/button';
import {useAuth} from '@/hooks/useAuth';
import {supabase} from '@/integrations/supabase/client';
import {maakInterestFollowupClient,type FollowupPage,type FollowupRequest} from '@/lib/portal/interestFollowup';
const labels={toegevoegd:'Kandidaat toegevoegd',fase_bijgewerkt:'Interesse ontvangen',bestaand:'Bestaande kandidaat',herbeoordelen:'Hernieuwde interesse beoordelen'};
type ReactionFilter='alle'|'interesse'|'bezichtiging'|'bod';
const parseFilter=(v:string|null):ReactionFilter=>v==='interesse'||v==='bezichtiging'||v==='bod'?v:'alle';
export default function ConnectInterestFollowup({objectId,relatieId=null,routeFilters=false}:{objectId:string;relatieId?:string|null;routeFilters?:boolean}){
 const location=useLocation(),navigate=useNavigate();
 const auth=useAuth();const allowed=auth.heeftToegang&&!auth.loading&&Boolean(auth.user);
 const client=useMemo(()=>maakInterestFollowupClient(async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?.user.id===auth.user?.id?data.session?.access_token??null:null;}),[auth.user?.id]);
 const [page,setPage]=useState<FollowupPage|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const [localFilter,setLocalFilter]=useState<ReactionFilter>('alle');
 const [localUnassigned,setLocalUnassigned]=useState(false);
 const query=new URLSearchParams(location.search);
 const filter=routeFilters?parseFilter(query.get('connectReactie')):localFilter;
 const onlyUnassigned=routeFilters?query.get('connectZonderTaak')==='1':localUnassigned;
 function updateFilter(key:'connectReactie'|'connectZonderTaak',value:string|null){
  const params=new URLSearchParams(location.search);
  if(value===null)params.delete(key);else params.set(key,value);
  navigate({pathname:location.pathname,search:params.toString()?'?'+params.toString():'',hash:location.hash},{replace:true,state:location.state});
 }
 const setFilter=(v:ReactionFilter)=>routeFilters?updateFilter('connectReactie',v==='alle'?null:v):setLocalFilter(v);
 const setOnlyUnassigned=(v:boolean)=>routeFilters?updateFilter('connectZonderTaak',v?'1':null):setLocalUnassigned(v);
 const bidsQuery=routeFilters?new URLSearchParams(location.search):new URLSearchParams();
 bidsQuery.set('tab','dealflow');
 const bidsHref='/objecten/'+objectId+'?'+bidsQuery.toString()+'#biedingen';
 const req=useRef<AbortController|null>(null);
 async function run(cmd:FollowupRequest){req.current?.abort();const ctrl=new AbortController();req.current=ctrl;setPage(null);setBusy(true);setError(false);try{const p=await client(cmd,ctrl.signal);if(!ctrl.signal.aborted)setPage(p);}catch{if(!ctrl.signal.aborted)setError(true);}finally{if(!ctrl.signal.aborted)setBusy(false);}}
 const load=(cursor:string|null)=>run({actie:'interesse_historie',objectId,relatieId,cursor});
 useEffect(()=>{setPage(null);setError(false);if(allowed)void load(null);return()=>req.current?.abort();},[client,allowed,objectId,relatieId]);
 if(!allowed)return null;
 const onlyOpen=routeFilters&&query.get('connectOpen')==='1';
 const visible=(page?.items??[]).filter(i=>(!onlyOpen||i.gedeeldeStatus!=='afgesloten')&&(filter==='alle'||i.type===filter)&&(!onlyUnassigned||!i.taakId));
 const typeLabels={alle:'Alle',interesse:'Interesse',bezichtiging:'Bezichtigingen',bod:'Biedingen'} as const;
 return <section className="border rounded-md p-3 space-y-3 min-w-0" aria-label="Bito Connect interesse"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Commerciële reacties · Bito Connect</h3><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void load(null)}>Vernieuwen</Button></div>
 {onlyOpen&&<p className="text-xs text-muted-foreground">Dashboardselectie: niet-afgesloten reacties. <button type="button" className="text-primary underline" onClick={()=>{const params=new URLSearchParams(location.search);params.delete('connectOpen');navigate({pathname:location.pathname,search:params.toString()},{replace:true})}}>Alle statussen tonen</button></p>}
 <p className="text-xs text-muted-foreground">Interesse, bezichtigingsverzoeken en koopvoorstellen die via het platform zijn ontvangen. De cijfers betreffen de geladen pagina.</p>
 {busy&&<p role="status" className="text-sm">Reacties laden…</p>}{error&&<div role="alert" className="rounded-md border p-3 text-sm"><p>Reacties konden niet worden geladen. Het aantal reacties is onbekend.</p><Button type="button" variant="outline" size="sm" onClick={()=>void load(null)}>Opnieuw proberen</Button></div>}
 {!busy&&!error&&page&&!page.items.length&&<p className="text-sm text-muted-foreground">Nog geen reacties via Bito Connect.</p>}
 {page&&page.items.length>0&&<div className="space-y-2"><div className="flex flex-wrap gap-1" aria-label="Reactietype">{(Object.keys(typeLabels) as (keyof typeof typeLabels)[]).map(t=><Button key={t} type="button" size="sm" variant={filter===t?'default':'outline'} aria-pressed={filter===t} onClick={()=>setFilter(t)}>{typeLabels[t]} ({page.items.filter(i=>t==='alle'||i.type===t).length})</Button>)}</div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyUnassigned} onChange={e=>setOnlyUnassigned(e.target.checked)}/> Zonder gekoppelde opvolgtaak</label><p className="text-xs text-muted-foreground">{visible.length} van {page.items.length} geladen reacties · filters gelden voor deze pagina.</p>{!visible.length&&<p className="text-sm text-muted-foreground">Geen reacties in deze selectie.</p>}</div>}
 {visible.map(i=><div key={i.eventId} className="rounded-md border p-3 text-sm space-y-2"><strong>{i.relatie} · {i.contact}</strong><p className="font-medium">{i.type==='bod'?'Bod ontvangen · ':i.type==='bezichtiging'?'Bezichtiging aangevraagd · ':'Interesse · '}{labels[i.uitkomst]} · versie {i.revision}</p>{i.momenten.length>0&&<ul className="space-y-1">{i.momenten.map(m=><li key={m.datum+m.tijd}>{dateLabel(m.datum)} · {m.tijd} uur</li>)}</ul>}{i.voorkeur&&<p className="whitespace-pre-wrap break-words">Voorkeur: {i.voorkeur}</p>}<p className="text-xs text-muted-foreground">{new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short'}).format(new Date(i.datum))}</p>
 {i.type==='bod'&&<p className="text-xs text-muted-foreground">Bedrag en biedingsvoorwaarden staan in het interne biedingsoverzicht. <Link className="text-primary underline" to={bidsHref}>Open biedingen</Link></p>}
 {i.taakId?<Link className="text-primary underline text-sm" to={'/taken/'+i.taakId}>Opvolgtaak bekijken · {i.taakStatus??'status onbekend'}</Link>:<Button type="button" size="sm" disabled={busy} onClick={()=>void run({actie:'interesse_toewijzen',objectId,relatieId,eventId:i.eventId})}>Opvolging aan mij toewijzen</Button>}{i.gedeeldeStatus!==undefined&&i.voortgangVersie!==undefined&&<ShareProgress key={i.eventId+':'+i.voortgangVersie} status={i.gedeeldeStatus} busy={busy} onShare={status=>void run({actie:'voortgang_delen',objectId,relatieId,eventId:i.eventId,verwachteVersie:i.voortgangVersie!,status})}/>}</div>)}
 {page?.nextCursor&&<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void load(page.nextCursor)}>Oudere reacties</Button>}
 </section>;
}

function ShareProgress({status,busy,onShare}:{status:typeof activityProgress._output;busy:boolean;onShare:(s:typeof activityProgress._output)=>void}){
 const [next,setNext]=useState(status);
 return <div className="border rounded p-2 space-y-2"><p className="text-xs">Extern gedeeld: {progressLabels[status]}</p><label className="text-xs">Voortgang delen met deze investeerder<select className="block w-full rounded border bg-background p-2 mt-1" value={next} disabled={busy} onChange={e=>setNext(e.target.value as typeof next)}>{Object.entries(progressLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><Button type="button" size="sm" variant="outline" disabled={busy||next===status} onClick={()=>onShare(next)}>Status delen</Button><p className="text-xs text-muted-foreground">Alleen deze status wordt extern gedeeld; geen interne notities of pipelinewijziging.</p></div>;
}
