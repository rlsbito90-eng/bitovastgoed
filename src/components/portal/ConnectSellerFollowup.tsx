import {useEffect,useMemo,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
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
export default function ConnectSellerFollowup({mode='dashboard',releaseId=null}:{mode?:'dashboard'|'inbox'|'intakes'|'accounts';releaseId?:string|null}){
 const auth=useAuth(),access=connectAccess(auth,IS_OFFLINE_PREVIEW),token=auth.session?.access_token;
 const send=useMemo(()=>maakSellerAdminReviewClient(async()=>token??null),[token]);
 if(!token||!sellerFollowupAllowed(auth,IS_OFFLINE_PREVIEW,access.admin))return null;
 return mode==='accounts'?<SellerAccountManagementReview enabled sourceBacked sessionKey={auth.user!.id} send={send} applicants={[]} releaseChoices={[]}/>:mode==='intakes'?<SellerIntakeReview key={auth.user?.id} send={send} autoLoad/>:mode==='inbox'?<SellerInboxReview key={auth.user?.id+':'+(releaseId??'')} send={send} initialReleaseId={releaseId} autoLoad/>:<Followup key={auth.user?.id} send={send}/>;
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
 return <section className="section-card p-3 space-y-2" aria-label="Connect opvolging">
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
  <Link className="rounded-lg border border-border/50 p-2.5 hover:bg-muted/30" to={sellerFollowupHref()}><span className="block text-xs text-muted-foreground">Connect · verkopersberichten</span><strong className={`text-lg tabular-nums ${data&&data.items.length>0?'text-accent':''}`}>{data?`${data.items.length}${data.meer?'+':''}`:'—'}</strong><span className="block text-xs text-muted-foreground">{current?.failed?'Berichtenstand niet beschikbaar':!data?'Reacties controleren…':'Reactie nodig · Open berichteninbox'}</span></Link>
  <Link className="rounded-lg border border-border/50 p-2.5 hover:bg-muted/30" to={sellerIntakeHref()}><span className="block text-xs text-muted-foreground">Vastgoedaanmeldingen</span><strong className="text-lg tabular-nums">{intakes.source===send&&intakes.count!==null?intakes.count:'—'}</strong><span className="block text-xs text-muted-foreground">{intakes.source===send&&intakes.count!==null?'Te beoordelen':'Aantal niet beschikbaar'}</span></Link>
 </div>
 {data&&data.items.length>0&&<div className="divide-y">{data.items.slice(0,3).map(r=><Link className="block py-2 text-sm" key={r.releaseId} to={sellerFollowupHref(r.releaseId)}><span className="font-medium break-words">{r.titel}</span><span className="text-muted-foreground"> · Reactie nodig</span></Link>)}</div>}
 </section>
}
