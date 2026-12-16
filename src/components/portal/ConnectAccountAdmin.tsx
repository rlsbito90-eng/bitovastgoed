import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {useLocation} from 'react-router-dom';
import {Button} from '@/components/ui/button';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';
import {maakAccountInboxClient,inboxStatus,type InboxPage} from '@/lib/portal/accountInboxClient';
import {maakOnboardingReviewClient} from '@/lib/portal/onboardingReviewClient';
import PortalAccountInbox from './PortalAccountInbox';
import {maakContactControlClient} from '@/lib/portal/contactControlClient';
type Client=ReturnType<typeof maakAccountInboxClient>;
type Review=ReturnType<typeof maakOnboardingReviewClient>;
export function ConnectAccountWorkspace({client,review,contactControl,autoLoad=false,initialFilter='in_beoordeling'}:{client:Client;review:Review;contactControl?:ReturnType<typeof maakContactControlClient>;autoLoad?:boolean;initialFilter?:ReturnType<typeof inboxStatus.parse>|'alle'}){
 const [page,setPage]=useState<InboxPage|null>(null),[cursor,setCursor]=useState<string|null>(null),[previous,setPrevious]=useState<(string|null)[]>([]),[loaded,setLoaded]=useState(autoLoad),[reload,setReload]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [contactNotice,setContactNotice]=useState('');
 const [mutating,setMutating]=useState(false);
 const mutation=useRef(false);
 const runMutation=useCallback(async <T,>(action:()=>Promise<T>):Promise<T>=>{
  if(mutation.current)throw Error('Er wordt al een accountwijziging verwerkt.');
  mutation.current=true;setMutating(true);
  try{return await action();}finally{mutation.current=false;setMutating(false);}
 },[]);
 const guardedReview=useMemo<Review>(()=>({...review,approve:cmd=>runMutation(()=>review.approve(cmd)),correct:cmd=>runMutation(()=>review.correct(cmd)),reactivate:cmd=>runMutation(()=>review.reactivate(cmd))}),[review,runMutation]);
 const guardedContact=useMemo(()=>contactControl?{...contactControl,change:(...args:Parameters<typeof contactControl.change>)=>runMutation(()=>contactControl.change(...args))}:undefined,[contactControl,runMutation]);
 const current=useRef<AbortController|null>(null);
 useEffect(()=>{if(!loaded)return;const ctrl=new AbortController();current.current=ctrl;setPage(null);setBusy(true);setError('');void client.read(cursor,ctrl.signal).then(p=>{if(!ctrl.signal.aborted)setPage(p);}).catch(()=>{if(!ctrl.signal.aborted)setError('Accountbeheer is niet beschikbaar. Er zijn geen gegevens geladen.');}).finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});return()=>ctrl.abort();},[client,cursor,loaded,reload]);
 function refresh(){current.current?.abort();setPage(null);setReload(n=>n+1);}
 const options=useMemo(()=>Object.fromEntries((page?.items??[]).map(x=>[x.id,x.contactOpties])),[page]);
 return <section className="space-y-3 min-w-0 pt-3" aria-label="Bito Connect accountbeheer">
 <p className="text-sm text-muted-foreground">Beheer externe investeerdersaccounts. Alleen geverifieerde e-mailmatches worden als CRM-koppeloptie getoond. Bevestig de juridische partij en bevoegdheid afzonderlijk. Dit is geen intern CRM-gebruikersbeheer.</p>
 {!loaded?<Button onClick={()=>setLoaded(true)}>Portalaccounts laden</Button>:<><Button variant="outline" size="sm" disabled={busy||mutating} onClick={refresh}>Vernieuwen</Button>
 {contactNotice&&<p role="status" className="text-sm">{contactNotice}</p>}
 {busy&&<p role="status">Portalaccounts laden…</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {page&&<><p className="text-xs text-muted-foreground">Maximaal 20 accounts per pagina. Statusaantallen gelden voor deze pagina.</p>
 <PortalAccountInbox initialFilter={initialFilter} parentBusy={mutating} contactControl={guardedContact} onContactChanged={result=>{setContactNotice(result.geblokkeerd?'Contacttoegang geblokkeerd. Opgeschorte accounts: '+result.opgeschort+'.':'Contactblokkade opgeheven. Accounts blijven opgeschort tot afzonderlijke herbeoordeling.');refresh();}} accounts={page.items} contactOpties={[]} contactOptiesPerAccount={options} onboardingReview={guardedReview} onAccountApproved={refresh} onAccountCorrected={refresh} onAccountReactivated={refresh} onBeoordeel={async request=>{const action=request.actie.type;if(action==='goedkeuren')return {ok:false};try{await runMutation(()=>client.transition(request.accountId,request.expectedRevision,action));refresh();return {ok:true};}catch{refresh();return {ok:false};}}}/>
 <div className="flex gap-2"><Button variant="outline" disabled={mutating||!previous.length} onClick={()=>{setCursor(previous.at(-1)??null);setPrevious(p=>p.slice(0,-1));}}>Vorige pagina</Button><Button variant="outline" disabled={mutating||!page.nextCursor} onClick={()=>{setPrevious(p=>[...p,cursor]);setCursor(page.nextCursor);}}>Volgende pagina</Button></div></>}
 </>}
 </section>;
}
export default function ConnectAccountAdmin(){
 const auth=useAuth(),location=useLocation();
 const statuses=new URLSearchParams(location.search).getAll('accountStatus'),parsed=inboxStatus.safeParse(statuses.length===1?statuses[0]:null);
 const initialFilter=statuses.length===1&&statuses[0]==='alle'?'alle' as const:parsed.success?parsed.data:'in_beoordeling' as const;
 const clients=useMemo(()=>{const token=async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?.user.id===auth.user?.id?data.session?.access_token??null:null;};return {client:maakAccountInboxClient(token),review:maakOnboardingReviewClient(token),contactControl:maakContactControlClient(token)};},[auth.user?.id]);
 if(auth.loading||!auth.isAdmin||!auth.user||import.meta.env.VITE_CONNECT_ACCOUNT_ADMIN_ENABLED!=='true')return null;
 return <ConnectAccountWorkspace key={auth.user.id+':'+initialFilter} {...clients} autoLoad initialFilter={initialFilter}/>;
}
