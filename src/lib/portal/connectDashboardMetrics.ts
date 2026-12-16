import {useEffect,useRef,useState} from 'react';
import {supabase} from '@/integrations/supabase/client';
import {maakAccountInboxClient,type InboxPage} from './accountInboxClient';
import {maakSellerAdminReviewClient,sellerAdminState,sellerInbox} from './sellerAdminReviewContract';
import {intakeSummary} from '../../../portal/sellerIntakeContract';

export type DashboardMetricKey='investors'|'investorsApproved'|'investorsPending'|'sellers'|'sellersApproved'|'sellersPending'|'objects'|'objectsPublished'|'objectsDraft'|'objectsPaused'|'objectsArchived'|'intakes'|'messages'|'interest'|'viewings'|'bids'|'legal';
export type DashboardMetrics=Partial<Record<DashboardMetricKey,number>>;
export type DashboardStatus={metrics:DashboardMetrics;loading:boolean;updatedAt:number|null;refresh:()=>void};

// A paginated list is a valid total only after all pages were read. Never
// silently count an incomplete page or convert a failure into zero.
export async function collectInvestorCounts(read:(cursor:string|null,signal?:AbortSignal)=>Promise<InboxPage>,signal?:AbortSignal,maxPages=5):Promise<DashboardMetrics>{
 let cursor:string|null=null,total=0,approved=0,pending=0;const seen=new Set<string>();
 for(let i=0;i<maxPages;i++){
  if(signal?.aborted)throw Error('Cancelled');
  const page=await read(cursor,signal);
  for(const row of page.items){if(seen.has(row.id))throw Error('Duplicate account');seen.add(row.id);total++;if(row.status==='goedgekeurd')approved++;if(row.status==='in_beoordeling')pending++}
  if(page.nextCursor===null)return {investors:total,investorsApproved:approved,investorsPending:pending};
  if(!page.items.length||page.nextCursor===cursor)throw Error('Incomplete page');
  cursor=page.nextCursor;
 }
 return {}; // large installations need a server aggregate, not a browser scan
}

export function sellerAccountCounts(raw:unknown):DashboardMetrics{
 const data=sellerAdminState.parse(raw);
 if(new Set(data.accounts.map(a=>a.id)).size!==data.accounts.length)throw Error('Duplicate seller');
 return {sellers:data.accounts.length,sellersApproved:data.accounts.filter(a=>a.status==='approved').length};
}
export function sellerMessageCount(raw:unknown):DashboardMetrics{
 const data=sellerInbox.parse(raw);if(data.items.some(r=>!r.reactieNodig))throw Error('Wrong filter');
 return data.meer?{}:{messages:data.items.length};
}

type Scope={userId:string|null;accounts:boolean;seller:boolean};
export function useConnectDashboardMetrics(scope:Scope):DashboardStatus{
 const [state,setState]=useState<{key:string;metrics:DashboardMetrics;loading:boolean;updatedAt:number|null}>({key:'',metrics:{},loading:false,updatedAt:null});
 const [revision,setRevision]=useState(0);
 const key=scope.userId+':'+scope.accounts+':'+scope.seller;
 const lastAttempt=useRef(0);
 useEffect(()=>{
  if(!scope.userId||(!scope.accounts&&!scope.seller))return;
  const controller=new AbortController(),signal=controller.signal;lastAttempt.current=Date.now();
  setState({key,metrics:{},loading:true,updatedAt:null});
  const token=async()=>{if(signal.aborted)return null;const {data,error}=await supabase.auth.getSession();return !error&&!signal.aborted&&data.session?.user.id===scope.userId?data.session?.access_token??null:null;};
  const investor=maakAccountInboxClient(token),seller=maakSellerAdminReviewClient(token);
  async function load(){
   const requests:Promise<DashboardMetrics>[]=[];
   if(scope.accounts)requests.push(collectInvestorCounts(investor.read,signal));
   if(scope.seller){
    requests.push(seller({actie:'lezen'},signal).then(sellerAccountCounts));
    // The directory is deliberately provider-verified and may exclude
    // unverified applicants. It is not a complete registration count.
    // The complete pending seller metric needs the aggregate endpoint.
    requests.push(seller({actie:'aanmeldingen_telling'},signal).then(raw=>({intakes:intakeSummary.parse(raw).teBeoordelen})));
    requests.push(seller({actie:'inbox',alleenReactieNodig:true},signal).then(sellerMessageCount));
   }
   const results=await Promise.allSettled(requests);
   if(signal.aborted)return;
   const metrics:DashboardMetrics={};
   for(const result of results)if(result.status==='fulfilled')Object.assign(metrics,result.value);
   setState({key,metrics,loading:false,updatedAt:Object.keys(metrics).length?Date.now():null});
  }
  void load();
  const refresh=()=>{if(document.visibilityState==='visible'&&Date.now()-lastAttempt.current>=60000)setRevision(n=>n+1)};
  const timer=window.setInterval(refresh,60000);
  window.addEventListener('focus',refresh);
  return()=>{controller.abort();window.clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[key,revision,scope.userId,scope.accounts,scope.seller]);
 const current=state.key===key?state:{metrics:{},loading:!!scope.userId&&(scope.accounts||scope.seller),updatedAt:null};
 return {...current,refresh:()=>setRevision(n=>n+1)};
}
