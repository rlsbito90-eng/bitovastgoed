import {useEffect,useMemo,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {useAuth} from '@/hooks/useAuth';
import {IS_OFFLINE_PREVIEW} from '@/lib/auth/offlinePreview';
import {connectAccess} from '@/lib/portal/connectNavigation';
import {sellerFollowupAllowed,sellerFollowupHref,sellerIntakeHref} from '@/lib/portal/sellerFollowupNavigation';
import {maakSellerAdminReviewClient,sellerInbox,type SellerInbox} from '@/lib/portal/sellerAdminReviewContract';
import {intakeSummary} from '../../../portal/sellerIntakeContract';
import SellerIntakeReview from './SellerIntakeReview';
import SellerAccountManagementReview from './SellerAccountManagementReview';
import SellerInboxReview from './SellerInboxReview';
import '../../../portal/seller-dashboard.css';
import './seller-management-crm.css';
export default function ConnectSellerFollowup({mode='dashboard',releaseId=null}:{mode?:'dashboard'|'inbox'|'intakes'|'accounts';releaseId?:string|null}){
 const location=useLocation(),query=new URLSearchParams(location.search);
 const auth=useAuth(),access=connectAccess(auth,IS_OFFLINE_PREVIEW),token=auth.session?.access_token;
 const send=useMemo(()=>maakSellerAdminReviewClient(async()=>token??null),[token]);
 if(!token||!sellerFollowupAllowed(auth,IS_OFFLINE_PREVIEW,access.admin))return null;
 return <div className="connect-seller-crm min-w-0">{mode==='accounts'?<SellerAccountManagementReview enabled sourceBacked internalWorkspace autoLoad initialFilter={query.get('sellerFilter')==='pending'?'pending':query.get('sellerFilter')==='approved'?'approved':'all'} sessionKey={auth.user!.id} send={send} applicants={[]} releaseChoices={[]}/>:mode==='intakes'?<SellerIntakeReview key={auth.user?.id} send={send} autoLoad initialPendingOnly={query.get('pending')==='1'}/>:mode==='inbox'?<SellerInboxReview key={auth.user?.id+':'+(releaseId??'')} send={send} initialReleaseId={releaseId} autoLoad initialReplyOnly={query.get('reply')==='1'}/>:<Followup key={auth.user?.id} send={send}/>}</div>;
}
function Followup({send}:{send:ReturnType<typeof maakSellerAdminReviewClient>}){
 const [state,setState]=useState<{data:SellerInbox|null;failed:boolean;source:typeof send}>({data:null,failed:false,source:send});
 const active=useRef<AbortController|null>(null);
 const [intakes,setIntakes]=useState<{count:number|null;source:typeof send}>({count:null,source:send});
 useEffect(()=>{let stopped=false;let current:AbortController|null=null;const load=async()=>{current?.abort();const c=new AbortController();current=c;try{const p=intakeSummary.parse(await send({actie:'aanmeldingen_telling'},c.signal));if(!stopped&&!c.signal.aborted)setIntakes({count:p.teBeoordelen,source:send})}catch{if(!stopped&&!c.signal.aborted)setIntakes({count:null,source:send})}};void load();const onFocus=()=>void load();window.addEventListener('focus',onFocus);const timer=window.setInterval(onFocus,60000);return()=>{stopped=true;current?.abort();window.removeEventListener('focus',onFocus);window.clearInterval(timer)}},[send]);
 useEffect(()=>{
  let stopped=false;const load=async()=>{active.current?.abort();const c=new AbortController();active.current=c;try{const data=sellerInbox.parse(await send({actie:'inbox',alleenReactieNodig:true},c.signal));if(data.items.some(r=>!r.reactieNodig))throw Error('Scope mismatch');if(!stopped&&!c.signal.aborted)setState({data,failed:false,source:send})}catch{if(!stopped&&!c.signal.aborted)setState({data:null,failed:true,source:send})}};
  void load();const onFocus=()=>void load();window.addEventListener('focus',onFocus);const timer=window.setInterval(onFocus,60000);
  return()=>{stopped=true;active.current?.abort();window.removeEventListener('focus',onFocus);window.clearInterval(timer)}
 },[send]);
 const current=state.source===send?state:null,data=current?.data;
 return <section className="section-card p-4 space-y-3" aria-label="Connect opvolging"><div className="flex items-center justify-between gap-3"><h2 className="section-title">Connect · verkopersberichten</h2>{data&&<strong>{data.items.length}{data.meer?'+':''}</strong>}</div>
 {current?.failed?<p className="text-sm text-muted-foreground" role="status">Berichtenstand niet beschikbaar.</p>:!data?<p className="text-sm text-muted-foreground" role="status">Reacties controleren…</p>:!data.items.length?<p className="text-sm text-muted-foreground">Geen gesprekken waarop Bito als volgende moet reageren.</p>:<div className="divide-y">{data.items.slice(0,3).map(r=><Link className="block py-2 text-sm" key={r.releaseId} to={sellerFollowupHref(r.releaseId)}><span className="block font-medium break-words">{r.titel}</span><span className="text-muted-foreground">Reactie nodig</span></Link>)}</div>}
 <Link className="text-sm text-primary underline" to={sellerFollowupHref()}>Open berichteninbox</Link><div className="border-t pt-3"><Link className="block text-sm font-medium" to={sellerIntakeHref()}>Vastgoedaanmeldingen · {intakes.source===send&&intakes.count!==null?intakes.count+' te beoordelen':'aantal niet beschikbaar'}</Link></div><p className="text-xs text-muted-foreground">Geen extra taak per bericht. Reactiestatus volgt het gesprek, onafhankelijk van leesstatus.</p></section>
}
