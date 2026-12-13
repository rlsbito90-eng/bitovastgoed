import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {useAuth} from '@/hooks/useAuth';
import {useDataStore} from '@/hooks/useDataStore';
import {BROKERAGE_DIRECTORY_CHANGED} from '@/lib/portal/brokerageSessionDirectorySignal';
import {supabase} from '@/integrations/supabase/client';
import {IS_OFFLINE_PREVIEW} from '@/lib/auth/offlinePreview';
import {maakRoleDraftProductionCandidateClient} from '@/lib/portal/brokerageRoleDraftReviewClient';
import {ROLE_SELLER_COLUMNS,roleSellerChoices} from '@/lib/portal/brokerageRoleSellerChoices';
import {maakBrokerageProductionCandidateClient} from '@/lib/portal/brokerageRegisterReviewClient';
import {brokerageBidChoices} from '@/lib/portal/brokerageDossierChoices';
import {loadBrokerageDirectory,brokerageDirectoryColumns} from '@/lib/portal/brokerageSessionDirectory';
import {OBJECT_PREVIEW_COLUMNS,PARTY_PREVIEW_COLUMNS,objectPreviewRow,partyPreviewRow,primaryContactName,relationIdentityPatch} from '@/lib/portal/legalDraftBundleObjectPreview';
import {maakOperatorProfileProductionCandidateClient} from '@/lib/portal/legalDraftBundleOperatorReviewClient';
import {maakTemplateClient} from '@/lib/portal/agreementTemplateClient';
// Internal release candidate: existing verified read-only ports, no new API or grants.
export const OBJECT_DOCUMENT_PREVIEW_APPROVED=true;
export const isObjectDocumentPreviewEnabled=(preview:unknown,operator:unknown)=>OBJECT_DOCUMENT_PREVIEW_APPROVED&&preview==='true'&&operator==='true';
import {BrokerageCandidateProvider,createBrokerageDraftVault,createObjectDocumentDraftVault,createBrokerageWriteFence,brokerageSessionContinuity,type BrokerageContextValue} from './BrokerageReviewContext';
// Source-controlled release gate, not a localStorage/query-string toggle.
export const ROLE_SESSION_CRM_UI_APPROVED=false;
export const ROLE_SESSION_CRM_WRITE_UI_APPROVED=false;
type RoleMode='closed'|'read-only'|'draft-write';
export function roleSessionUiMode(enabled:unknown,write:unknown):RoleMode{
 return ROLE_SESSION_CRM_UI_APPROVED&&enabled==='true'?(ROLE_SESSION_CRM_WRITE_UI_APPROVED&&write==='true'?'draft-write':'read-only'):'closed';
}
export const BROKERAGE_CRM_UI_APPROVED=true;
export const BROKERAGE_CRM_WRITE_UI_APPROVED=true;
export const isBrokerageWriterUiEnabled=(value:unknown)=>BROKERAGE_CRM_WRITE_UI_APPROVED&&value==='true';
export function isBrokerageCandidateUiAllowed(args:{approved:boolean;origin:string;offline:boolean;admin:boolean;hasSession:boolean;loading:boolean}){
 return args.approved===true&&args.origin==='https://bitovastgoed.vercel.app'&&!args.offline&&args.admin&&args.hasSession&&!args.loading;
}
export default function BrokerageCrmBoundary({children}:{children:ReactNode}){
 const origin=typeof window==='undefined'?'':window.location.origin;
 if(!BROKERAGE_CRM_UI_APPROVED||origin!=='https://bitovastgoed.vercel.app'||IS_OFFLINE_PREVIEW)return <>{children}</>;
 return <BrokerageCandidateBoundary approved={BROKERAGE_CRM_UI_APPROVED} origin={origin} writeApproved={isBrokerageWriterUiEnabled(import.meta.env.VITE_CONNECT_BROKERAGE_DRAFT_WRITE_ENABLED)} roleMode={roleSessionUiMode(import.meta.env.VITE_CONNECT_ROLE_SESSION_ENABLED,import.meta.env.VITE_CONNECT_ROLE_SESSION_DRAFT_WRITE_ENABLED)} objectPreviewApproved={isObjectDocumentPreviewEnabled(import.meta.env.VITE_CONNECT_OBJECT_DOCUMENT_PREVIEW_ENABLED,import.meta.env.VITE_CONNECT_OPERATOR_PROFILE_ENABLED)}>{children}</BrokerageCandidateBoundary>;
}
// Kept separate for synthetic acceptance; only root source gate mounts this in CRM.
export function BrokerageCandidateBoundary({children,approved,origin,writeApproved=false,roleMode='closed',objectPreviewApproved=false}:{children:ReactNode;approved:boolean;origin:string;writeApproved?:boolean;roleMode?:RoleMode;objectPreviewApproved?:boolean}){
 const auth=useAuth();
 const {relaties,objecten,deals,updateRelatie}=useDataStore();
 // Ordinary CRM data is an invalidation hint ONLY, never a source of register choices.
 // A primitive signature prevents unrelated edits/re-renders triggering fresh queries.
 const directorySignal=useMemo(()=>JSON.stringify([
  relaties.map(r=>[r.id,r.bedrijfsnaam,r.contactpersoon,r.softDeletedAt,r.juridischeHoedanigheid,r.kvkNummer,r.vestigingsadres,r.vestigingsplaats]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),
  objecten.map(o=>[o.id,o.titel,o.adres,o.plaats,o.isArchived,o.softDeletedAt,(o as any).verkoperRelatieId,(o as any).eigenaarRelatieId]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),
  deals.map(d=>[d.id,d.objectId,d.relatieId,d.fase,d.isArchived,d.softDeletedAt]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))
 ]),[relaties,objecten,deals]);
 const [revision,setRevision]=useState(0);
 const refresh=useCallback(()=>setRevision(r=>r+1),[]);
 const subject=auth.user?.id??'',token=auth.session?.access_token??'';
 const allowed=isBrokerageCandidateUiAllowed({approved,origin,offline:IS_OFFLINE_PREVIEW,admin:auth.isAdmin,hasSession:!!token&&!!subject&&auth.session?.user.id===subject,loading:auth.loading});
 // Identity object is never a React key or persisted; any token/user/role change
 // invalidates old snapshots synchronously, including same-user re-login.
 useEffect(()=>{
  if(!allowed)return;
  window.addEventListener(BROKERAGE_DIRECTORY_CHANGED,refresh);
  return ()=>window.removeEventListener(BROKERAGE_DIRECTORY_CHANGED,refresh);
 },[allowed,refresh]);
 const scope=useMemo(()=>({allowed,subject,token,origin,writeApproved,roleMode,objectPreviewApproved}),[allowed,subject,token,origin,writeApproved,roleMode,objectPreviewApproved,directorySignal,revision]);
 const active=useRef(scope);active.current=scope;
 // Only one uninterrupted admin session can own a vault. Role/subject/session
 // changes or absent continuity claims synchronously erase its contents.
 const continuity=scope.allowed&&(scope.writeApproved||scope.roleMode==='draft-write')?brokerageSessionContinuity(scope.token,scope.subject):null;
 const vaultOwner=continuity?scope.origin+'|'+scope.subject+'|'+continuity:null;
 const drafts=useRef<{owner:string|null;vault:ReturnType<typeof createBrokerageDraftVault>;fence:ReturnType<typeof createBrokerageWriteFence>;roleFence:ReturnType<typeof createBrokerageWriteFence>}>({owner:null,vault:createBrokerageDraftVault(),fence:createBrokerageWriteFence(),roleFence:createBrokerageWriteFence()});
 if(drafts.current.owner!==vaultOwner){drafts.current.vault.clear();drafts.current={owner:vaultOwner,vault:createBrokerageDraftVault(),fence:createBrokerageWriteFence(),roleFence:createBrokerageWriteFence()};}
 const ownedVault=drafts.current.vault,ownedFence=drafts.current.fence,roleFence=drafts.current.roleFence;
 // A token refresh may temporarily set loading=true. Preserve only the form
 // of the same authenticated admin session; never expose it until reverified.
 const documentContinuity=auth.isAdmin&&scope.objectPreviewApproved&&auth.session?.user.id===subject?brokerageSessionContinuity(token,subject):null;
 const documentOwner=documentContinuity?origin+'|'+subject+'|'+documentContinuity:null;
 const documentDrafts=useRef({owner:documentOwner,vault:createObjectDocumentDraftVault()});
 if(documentDrafts.current.owner!==documentOwner){documentDrafts.current.vault.clear();documentDrafts.current={owner:documentOwner,vault:createObjectDocumentDraftVault()};}
 const documentVault=documentDrafts.current.vault;
 const [snapshot,setSnapshot]=useState<{scope:typeof scope;value:BrokerageContextValue|null}|null>(null);
 useEffect(()=>{
  if(!scope.allowed)return;
  const controller=new AbortController(),signal=controller.signal;
  let blocked=false,focusCheck:Promise<void>|null=null;
  const current=(requestSignal?:AbortSignal)=>!blocked&&active.current===scope&&!signal.aborted&&!requestSignal?.aborted;
  const verifySession=async(requestSignal?:AbortSignal)=>{
   if(!current(requestSignal))throw Error('Sessie gewijzigd');
   const {data,error}=await supabase.auth.getSession();
   if(error||data.session?.user.id!==scope.subject||data.session.access_token!==scope.token||!current(requestSignal))throw Error('Sessie gewijzigd');
  };
  const verify=async(requestSignal?:AbortSignal)=>{
   // A foreground recheck does not destroy the form. New commands wait for
   // the fresh RLS check; denied or changed scopes cannot dispatch.
   if(focusCheck)await focusCheck;
   await verifySession(requestSignal);
  };
  const verifyAdmin=async()=>{
   await verifySession();
   const roles=await supabase.from('user_roles').select('role').eq('user_id',scope.subject).abortSignal(signal);
   await verifySession();
   if(roles.error)throw Error('Beheerdersrechten niet beschikbaar');
   if(!roles.data?.some(r=>r.role==='admin')){documentVault.clear();ownedVault.clear();throw Error('Geen actuele beheerdersrechten');}
  };
  const readDirectory=()=>loadBrokerageDirectory(async(table,offset,limit,sig)=>{
   await verifySession(sig);
   const result=await supabase.from(table as any).select(brokerageDirectoryColumns[table],{count:'exact'}).is('soft_deleted_at',null).order('id',{ascending:true}).range(offset,offset+limit-1).abortSignal(sig);
   await verifySession(sig);
   if(result.error)throw Error('Dossiers niet beschikbaar');
   return {data:result.data,count:result.count};
  },signal);
  let onVisible:(()=>void)|undefined;
  void (async()=>{
   try{
    await verifyAdmin();
    const options=await readDirectory();
    await verifySession();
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
    if(OBJECT_DOCUMENT_PREVIEW_APPROVED&&scope.objectPreviewApproved===true){
     const token=async()=>{await verify();return scope.token;};
     const operator=maakOperatorProfileProductionCandidateClient(scope.origin,token);
     const templates=maakTemplateClient(token);
     if(documentOwner)value.objectDocumentDraftVault={read:id=>current()&&options.objects.some(o=>o.id===id)?documentVault.read(id):undefined,write:(id,d)=>{if(current()&&options.objects.some(o=>o.id===id))documentVault.write(id,d);},drop:id=>{if(current())documentVault.drop(id);}};
     if(documentOwner&&typeof updateRelatie==='function')value.objectDocumentPartySave=async(p,capacity,supplement)=>{
      if(!options.relations.some(r=>r.id===p.id))throw Error('Geen toegang tot relatie');
      await verify();
      const latest=partyPreviewRow.parse(await value.objectDocumentPreview!.party(p.id,new AbortController().signal));
      if(latest.updated_at!==p.updated_at||JSON.stringify(latest)!==JSON.stringify(partyPreviewRow.parse(p)))throw Error('Relatie gewijzigd; vernieuw de dossierbronnen.');
      const patch=relationIdentityPatch(latest,capacity,supplement);
      await verify();
      await updateRelatie(p.id,patch,latest.updated_at);
      if(current())refresh();
     };
     value.objectDocumentPreview={
      object:async(id,requestSignal)=>{
       if(!options.objects.some(o=>o.id===id))throw Error('Geen toegang tot object');
       await verify(requestSignal);
       const result=await supabase.from('objecten').select(OBJECT_PREVIEW_COLUMNS).eq('id',id).is('soft_deleted_at',null).abortSignal(requestSignal).single();
       await verify(requestSignal);
       if(result.error)throw Error('Objectgegevens niet beschikbaar');
       return objectPreviewRow.parse(result.data);
      },
      party:async(id,requestSignal)=>{
       if(!options.relations.some(r=>r.id===id))throw Error('Geen toegang tot relatie');
       await verify(requestSignal);
       const result=await supabase.from('relaties').select(PARTY_PREVIEW_COLUMNS).eq('id',id).is('soft_deleted_at',null).abortSignal(requestSignal).single();
       await verify(requestSignal);
       if(result.error)throw Error('Relatiegegevens niet beschikbaar');
       const party=partyPreviewRow.parse(result.data);
       if(party.id!==id)throw Error('party_contact_scope_mismatch');
       if(party.contactpersoon?.trim())return party;
       const contacts=await supabase.from('relatie_contactpersonen').select('relatie_id,naam,is_primair').eq('relatie_id',id).eq('is_primair',true).limit(2).abortSignal(requestSignal);
       await verify(requestSignal);
       if(contacts.error)throw Error('party_contact_read_failed');
       return partyPreviewRow.parse({...party,contactpersoon:primaryContactName(contacts.data,id)});
      },
      brokerage:async(cmd,requestSignal)=>{
       if(cmd.actie!=='lezen'&&cmd.actie!=='historie'||!options.objects.some(o=>o.id===cmd.objectId))throw Error('Alleen-lezen concept');
       await verify(requestSignal);const result=await delegate(cmd,requestSignal);await verify(requestSignal);return result;
      },
      operator:async(cmd,requestSignal)=>{
       if(cmd.actie!=='lezen')throw Error('Alleen-lezen concept');
       await verify(requestSignal);const result=await operator(cmd,requestSignal);await verify(requestSignal);return result;
      },
      templates:{request:async(cmd,requestSignal)=>{
       if(cmd.actie!=='lezen')throw Error('Alleen-lezen concept');
       await verify(requestSignal);const result=await templates.request(cmd,requestSignal);await verify(requestSignal);return result;
      }}
     };
    }
    if(scope.roleMode!=='closed'){
     const roleDelegate=maakRoleDraftProductionCandidateClient(scope.origin,async()=>{await verify();return scope.token;});
     value.roleDraftReview={readOnly:scope.roleMode!=='draft-write'||!vaultOwner,
      loadSellers:async(objectId,requestSignal)=>{
       if(!options.objects.some(o=>o.id===objectId))throw Error('Geen toegang tot object');
       await verify(requestSignal);
       const result=await supabase.from('objecten').select(ROLE_SELLER_COLUMNS).eq('id',objectId).is('soft_deleted_at',null).abortSignal(requestSignal);
       await verify(requestSignal);
       if(result.error)throw Error('Verkopende partij niet beschikbaar');
       return roleSellerChoices(result.data,objectId,options.relations);
      },client:async(command,requestSignal)=>{
       await verify(requestSignal);
       if(!options.objects.some(o=>o.id===command.objectId))throw Error('Geen toegang tot object');
       if(command.actie==='lezen'){
        if(roleFence.state(command.objectId)==='pending')throw Error('Registratie nog in behandeling');
        const result=await roleDelegate(command,requestSignal);
        await verify(requestSignal);
        roleFence.acknowledge(command.objectId);
        return result;
       }
       if(scope.roleMode!=='draft-write'||!vaultOwner)throw Error('Alleen-lezen');
       const ticket=roleFence.begin(command.objectId);let confirmed=false;
       try{
        const result=await roleDelegate(command,requestSignal);
        await verify(requestSignal);confirmed=true;return result;
       }finally{roleFence.finish(command.objectId,ticket,confirmed);}
      }};
    }
    if(current()){
     setSnapshot({scope,value});
     onVisible=()=>{
      if(document.visibilityState!=='visible'||!current()||focusCheck)return;
      focusCheck=(async()=>{
       try{
        await verifyAdmin();
        const fresh=await readDirectory();
        await verifySession();
        // Keep the exact existing provider and mounted document UI if the
        // directory did not change. Actual edits still invalidate the scope.
        if(fresh.sourceFingerprint!==options.sourceFingerprint){
         blocked=true;refresh();
        }
       }catch{
        if(current()){blocked=true;ownedVault.clear();setSnapshot({scope,value:null});}
       }
      })().finally(()=>{focusCheck=null;});
     };
     document.addEventListener('visibilitychange',onVisible);
    }
   }catch{if(current()){ownedVault.clear();setSnapshot({scope,value:null});}}
  })();
  return ()=>{controller.abort();if(onVisible)document.removeEventListener('visibilitychange',onVisible);};
 },[scope,ownedVault,ownedFence,roleFence,vaultOwner,documentOwner,documentVault,refresh,updateRelatie]);
 // Stable provider position: switching/loading/revocation never remounts the ordinary CRM.
 return <BrokerageCandidateProvider roleCandidate={roleMode!=='closed'} origin={origin} value={scope.allowed&&snapshot?.scope===scope?snapshot.value:null} directoryRefresh={scope.allowed?{status:snapshot?.scope!==scope?'loading':snapshot.value?'ready':'error',refresh}:null}>{children}</BrokerageCandidateProvider>;
}
