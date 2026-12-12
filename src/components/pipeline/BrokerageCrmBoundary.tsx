import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {useAuth} from '@/hooks/useAuth';
import {useDataStore} from '@/hooks/useDataStore';
import {BROKERAGE_DIRECTORY_CHANGED} from '@/lib/portal/brokerageSessionDirectorySignal';
import {supabase} from '@/integrations/supabase/client';
import {IS_OFFLINE_PREVIEW} from '@/lib/auth/offlinePreview';
import {maakBrokerageProductionCandidateClient} from '@/lib/portal/brokerageRegisterReviewClient';
import {brokerageBidChoices} from '@/lib/portal/brokerageDossierChoices';
import {loadBrokerageDirectory,brokerageDirectoryColumns} from '@/lib/portal/brokerageSessionDirectory';
import {BrokerageCandidateProvider,createBrokerageDraftVault,createBrokerageWriteFence,brokerageSessionContinuity,type BrokerageContextValue} from './BrokerageReviewContext';
// Source-controlled release gate, not a localStorage/query-string toggle.
export const BROKERAGE_CRM_UI_APPROVED=true;
export const BROKERAGE_CRM_WRITE_UI_APPROVED=true;
export const isBrokerageWriterUiEnabled=(value:unknown)=>BROKERAGE_CRM_WRITE_UI_APPROVED&&value==='true';
export function isBrokerageCandidateUiAllowed(args:{approved:boolean;origin:string;offline:boolean;admin:boolean;hasSession:boolean;loading:boolean}){
 return args.approved===true&&args.origin==='https://bitovastgoed.vercel.app'&&!args.offline&&args.admin&&args.hasSession&&!args.loading;
}
export default function BrokerageCrmBoundary({children}:{children:ReactNode}){
 const origin=typeof window==='undefined'?'':window.location.origin;
 if(!BROKERAGE_CRM_UI_APPROVED||origin!=='https://bitovastgoed.vercel.app'||IS_OFFLINE_PREVIEW)return <>{children}</>;
 return <BrokerageCandidateBoundary approved={BROKERAGE_CRM_UI_APPROVED} origin={origin} writeApproved={isBrokerageWriterUiEnabled(import.meta.env.VITE_CONNECT_BROKERAGE_DRAFT_WRITE_ENABLED)}>{children}</BrokerageCandidateBoundary>;
}
// Kept separate for synthetic acceptance; only root source gate mounts this in CRM.
export function BrokerageCandidateBoundary({children,approved,origin,writeApproved=false}:{children:ReactNode;approved:boolean;origin:string;writeApproved?:boolean}){
 const auth=useAuth();
 const {relaties,objecten,deals}=useDataStore();
 // Ordinary CRM data is an invalidation hint ONLY, never a source of register choices.
 // A primitive signature prevents unrelated edits/re-renders triggering fresh queries.
 const directorySignal=useMemo(()=>JSON.stringify([
  relaties.map(r=>[r.id,r.bedrijfsnaam,r.contactpersoon,r.softDeletedAt]),
  objecten.map(o=>[o.id,o.titel,o.adres,o.plaats,o.isArchived,o.softDeletedAt]),
  deals.map(d=>[d.id,d.objectId,d.relatieId,d.fase,d.isArchived,d.softDeletedAt])
 ]),[relaties,objecten,deals]);
 const [revision,setRevision]=useState(0);
 const refresh=useCallback(()=>setRevision(r=>r+1),[]);
 const subject=auth.user?.id??'',token=auth.session?.access_token??'';
 const allowed=isBrokerageCandidateUiAllowed({approved,origin,offline:IS_OFFLINE_PREVIEW,admin:auth.isAdmin,hasSession:!!token&&!!subject&&auth.session?.user.id===subject,loading:auth.loading});
 // Identity object is never a React key or persisted; any token/user/role change
 // invalidates old snapshots synchronously, including same-user re-login.
 useEffect(()=>{
  if(!allowed)return;
  const onVisible=()=>{if(document.visibilityState==='visible')refresh();};
  window.addEventListener(BROKERAGE_DIRECTORY_CHANGED,refresh);
  document.addEventListener('visibilitychange',onVisible);
  return ()=>{window.removeEventListener(BROKERAGE_DIRECTORY_CHANGED,refresh);document.removeEventListener('visibilitychange',onVisible);};
 },[allowed,refresh]);
 const scope=useMemo(()=>({allowed,subject,token,origin,writeApproved}),[allowed,subject,token,origin,writeApproved,directorySignal,revision]);
 const active=useRef(scope);active.current=scope;
 // Only one uninterrupted admin session can own a vault. Role/subject/session
 // changes or absent continuity claims synchronously erase its contents.
 const continuity=scope.allowed&&scope.writeApproved?brokerageSessionContinuity(scope.token,scope.subject):null;
 const vaultOwner=continuity?scope.origin+'|'+scope.subject+'|'+continuity:null;
 const drafts=useRef<{owner:string|null;vault:ReturnType<typeof createBrokerageDraftVault>;fence:ReturnType<typeof createBrokerageWriteFence>}>({owner:null,vault:createBrokerageDraftVault(),fence:createBrokerageWriteFence()});
 if(drafts.current.owner!==vaultOwner){drafts.current.vault.clear();drafts.current={owner:vaultOwner,vault:createBrokerageDraftVault(),fence:createBrokerageWriteFence()};}
 const ownedVault=drafts.current.vault,ownedFence=drafts.current.fence;
 const [snapshot,setSnapshot]=useState<{scope:typeof scope;value:BrokerageContextValue|null}|null>(null);
 useEffect(()=>{
  if(!scope.allowed)return;
  const controller=new AbortController(),signal=controller.signal;
  const current=(requestSignal?:AbortSignal)=>active.current===scope&&!signal.aborted&&!requestSignal?.aborted;
  const verify=async(requestSignal?:AbortSignal)=>{
   if(!current(requestSignal))throw Error('Sessie gewijzigd');
   const {data,error}=await supabase.auth.getSession();
   if(error||data.session?.user.id!==scope.subject||data.session.access_token!==scope.token||!current(requestSignal))throw Error('Sessie gewijzigd');
  };
  void (async()=>{
   try{
    await verify();
    // AuthProvider keeps old roles visible during token refresh. Require a fresh
    // RLS-scoped admin result before exposing any recovered concept or directory.
    const roles=await supabase.from('user_roles').select('role').eq('user_id',scope.subject).abortSignal(signal);
    await verify();
    if(roles.error||!roles.data?.some(r=>r.role==='admin'))throw Error('Geen actuele beheerdersrechten');
    const options=await loadBrokerageDirectory(async(table,offset,limit,sig)=>{
     await verify(sig);
     const result=await supabase.from(table as any).select(brokerageDirectoryColumns[table],{count:'exact'}).is('soft_deleted_at',null).order('id',{ascending:true}).range(offset,offset+limit-1).abortSignal(sig);
     await verify(sig);
     if(result.error)throw Error('Dossiers niet beschikbaar');
     return {data:result.data,count:result.count};
    },signal);
    await verify();
    const delegate=maakBrokerageProductionCandidateClient(scope.origin,async()=>{await verify();return scope.token;});
    const value:BrokerageContextValue={...options,draftOnly:true,readOnly:!scope.writeApproved||!vaultOwner,
     writeReview:vaultOwner?{state:id=>current()?ownedFence.state(id):null,acknowledge:id=>current()&&ownedFence.acknowledge(id)}:undefined,
     draftVault:vaultOwner?{
      read:key=>current()?ownedVault.read(key):undefined,
      write:(key,draft)=>{if(current())ownedVault.write(key,draft);},
      drop:key=>{if(current())ownedVault.drop(key);}
     }:undefined,client:async(command,requestSignal)=>{
     await verify(requestSignal);
     if(command.actie!=='registreren'){
      const result=await delegate(command,requestSignal);
      await verify(requestSignal);return result;
     }
     if(!scope.writeApproved||!vaultOwner)throw Error('Alleen-lezen');
     // Set the fence before dispatch. It survives same-session directory/token
     // refresh even when the previous component and fetch are aborted.
     const ticket=ownedFence.begin(command.objectId);let confirmed=false;
     try{
      const result=await delegate(command,requestSignal);
      await verify(requestSignal);confirmed=true;return result;
     }finally{ownedFence.finish(command.objectId,ticket,confirmed);}
    },loadBids:async(objectId,requestSignal)=>{
     if(!options.objects.some(o=>o.id===objectId))throw Error('Geen toegang tot object');
     await verify(requestSignal);
     const result=await supabase.from('biedingen' as any).select('id,object_id,relatie_id,deal_id,bedrag,currency,bieddatum,status',{count:'exact'}).eq('object_id',objectId).eq('currency','EUR').order('bieddatum',{ascending:false}).order('id',{ascending:false}).limit(501).abortSignal(requestSignal);
     await verify(requestSignal);
     if(result.error||!Array.isArray(result.data)||result.count!==result.data.length)throw Error('Biedingen niet beschikbaar');
     return brokerageBidChoices(result.data,objectId,options.relations);
    }};
    if(current())setSnapshot({scope,value});
   }catch{if(current()){ownedVault.clear();setSnapshot({scope,value:null});}}
  })();
  return ()=>controller.abort();
 },[scope,ownedVault,ownedFence,vaultOwner]);
 // Stable provider position: switching/loading/revocation never remounts the ordinary CRM.
 return <BrokerageCandidateProvider origin={origin} value={scope.allowed&&snapshot?.scope===scope?snapshot.value:null} directoryRefresh={scope.allowed?{status:snapshot?.scope!==scope?'loading':snapshot.value?'ready':'error',refresh}:null}>{children}</BrokerageCandidateProvider>;
}
