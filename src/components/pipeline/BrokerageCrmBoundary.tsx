import {useMemo,useRef,type ReactNode} from 'react';
import {useAuth} from '@/hooks/useAuth';
import {useDataStore} from '@/hooks/useDataStore';
import {supabase} from '@/integrations/supabase/client';
import {IS_OFFLINE_PREVIEW} from '@/lib/auth/offlinePreview';
import {maakBrokerageProductionCandidateClient} from '@/lib/portal/brokerageRegisterReviewClient';
import {brokerageDossierChoices,brokerageBidChoices} from '@/lib/portal/brokerageDossierChoices';
import {BrokerageCandidateProvider,type BrokerageContextValue} from './BrokerageReviewContext';
// Source-controlled release gate, not a localStorage/query-string toggle.
export const BROKERAGE_CRM_UI_APPROVED=false;
export function isBrokerageCandidateUiAllowed(args:{approved:boolean;origin:string;offline:boolean;admin:boolean;hasSession:boolean;loading:boolean}){
 return args.approved===true&&args.origin==='https://bitovastgoed.vercel.app'&&!args.offline&&args.admin&&args.hasSession&&!args.loading;
}
export default function BrokerageCrmBoundary({children}:{children:ReactNode}){
 // Do not mount any additional hooks or make requests in the closed release.
 if(!BROKERAGE_CRM_UI_APPROVED)return <>{children}</>;
 return <CandidateBoundary>{children}</CandidateBoundary>;
}
function CandidateBoundary({children}:{children:ReactNode}){
 const auth=useAuth(),store=useDataStore();
 const origin=typeof window==='undefined'?'':window.location.origin;
 const allowed=isBrokerageCandidateUiAllowed({approved:BROKERAGE_CRM_UI_APPROVED,origin,offline:IS_OFFLINE_PREVIEW,admin:auth.isAdmin,hasSession:!!auth.session&&auth.session.user.id===auth.user?.id,loading:auth.loading||store.loading});
 const subject=auth.user?.id??'';
 if(!allowed)return <>{children}</>;
 return <Active key={subject} subject={subject} origin={origin}>{children}</Active>;
}
function Active({children,subject,origin}:{children:ReactNode;subject:string;origin:string}){
 const {relaties,objecten,deals}=useDataStore(),auth=useAuth();
 const active=useRef(auth);active.current=auth;
 const client=useMemo(()=>maakBrokerageProductionCandidateClient(origin,async()=>{
  if(!active.current.isAdmin||active.current.user?.id!==subject)return null;
  const {data,error}=await supabase.auth.getSession();
  if(error||data.session?.user.id!==subject||!active.current.isAdmin||active.current.user?.id!==subject)return null;
  return data.session.access_token;
 }),[origin,subject]);
 const options=useMemo(()=>brokerageDossierChoices(relaties,objecten,deals),[relaties,objecten,deals]);
 const value=useMemo<BrokerageContextValue>(()=>({...options,client,draftOnly:true,loadBids:async(objectId,signal)=>{
  if(signal.aborted||!active.current.isAdmin||active.current.user?.id!==subject||!options.objects.some(o=>o.id===objectId))throw Error('Geen toegang tot object');
  const {data,error}=await supabase.auth.getSession();
  if(error||data.session?.user.id!==subject||signal.aborted||!active.current.isAdmin||active.current.user?.id!==subject)throw Error('Geen sessie');
  // Existing CRM user/RLS; no private table access or service-role key.
  // Request one extra row so a truncated list is never presented as complete.
  const result=await supabase.from('biedingen' as any).select('id,object_id,relatie_id,deal_id,bedrag,currency,bieddatum,status').eq('object_id',objectId).eq('currency','EUR').order('bieddatum',{ascending:false}).order('id',{ascending:false}).limit(501).abortSignal(signal);
  if(result.error||signal.aborted||!active.current.isAdmin||active.current.user?.id!==subject)throw Error('Biedingen niet beschikbaar');
  return brokerageBidChoices(result.data,objectId,options.relations);
 }}),[options,client,subject]);
 return <BrokerageCandidateProvider origin={origin} value={value}>{children}</BrokerageCandidateProvider>;
}
