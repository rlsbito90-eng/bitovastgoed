import {createContext,useContext,type ReactNode} from 'react';
import type {RoleDraftClient} from '@/lib/portal/brokerageRoleDraftContract';
import type {BrokerageClient,BrokeragePayload} from '@/lib/portal/brokerageRegisterContract';
import type {BrokerageChoice} from './BrokerageRegister';
import type {ObjectPreviewPorts,PartyIdentitySave} from '@/lib/portal/legalDraftBundleObjectPreview';
import type {ObjectDocumentDraft} from './BrokerageObjectDocumentPreview';
export type ObjectDocumentDraftVault={read:(objectId:string)=>ObjectDocumentDraft|undefined;write:(objectId:string,draft:ObjectDocumentDraft)=>void;drop:(objectId:string)=>void};
// Session-local input only. Never persist an agreement, authorization, token or rendered document.
export function createObjectDocumentDraftVault(){
 const drafts=new Map<string,ObjectDocumentDraft>();
 return {read:(id:string)=>{const d=drafts.get(id);return d?structuredClone(d):undefined;},write:(id:string,d:ObjectDocumentDraft)=>{if(!drafts.has(id)&&drafts.size>=25)drafts.delete(drafts.keys().next().value!);drafts.set(id,structuredClone(d));},drop:(id:string)=>{drafts.delete(id);},clear:()=>drafts.clear()};
}
export type BrokerageUnsavedDraft={payer:string;side:'koper'|'verkoper';payload:BrokeragePayload;partner:string};
export type BrokerageDraftVault={read:(key:string)=>BrokerageUnsavedDraft|undefined;write:(key:string,draft:BrokerageUnsavedDraft)=>void;drop:(key:string)=>void};
export function createBrokerageDraftVault(){
 // Volatile only. No browser storage, tokens, legal evidence or automatic submission.
 const drafts=new Map<string,BrokerageUnsavedDraft>();
 const copy=(d:BrokerageUnsavedDraft):BrokerageUnsavedDraft=>({...d,payload:{...d.payload,status:'concept',evidence_reference:null,partner_allocations:d.payload.partner_allocations.map(a=>({...a}))}});
 return {read:(key:string)=>{const d=drafts.get(key);return d?copy(d):undefined;},write:(key:string,d:BrokerageUnsavedDraft)=>{if(!drafts.has(key)&&drafts.size>=10)drafts.delete(drafts.keys().next().value!);drafts.set(key,copy(d));},drop:(key:string)=>{drafts.delete(key);},clear:()=>drafts.clear()};
}
// One unresolved command per object and uninterrupted login session. This is
// an in-memory safety fence, not durable idempotency or an authorization check.
export type BrokerageWriteState='pending'|'uncertain'|null;
export type BrokerageWriteReview={state:(objectId:string)=>BrokerageWriteState;acknowledge:(objectId:string)=>boolean};
export function createBrokerageWriteFence(){
 const entries=new Map<string,{ticket:object;state:'pending'|'uncertain'}>();
 return {
  state:(id:string):BrokerageWriteState=>entries.get(id)?.state??null,
  begin:(id:string)=>{if(entries.has(id)||entries.size>=100)throw Error('Controleer eerdere registratie eerst');const ticket={};entries.set(id,{ticket,state:'pending'});return ticket;},
  finish:(id:string,ticket:object,confirmed:boolean)=>{if(entries.get(id)?.ticket!==ticket)return;if(confirmed)entries.delete(id);else entries.set(id,{ticket,state:'uncertain'});},
  acknowledge:(id:string)=>{if(entries.get(id)?.state!=='uncertain')return false;entries.delete(id);return true;}
 };
}
// This claim is only a continuity discriminator for in-memory UX, never authorization.
export function brokerageSessionContinuity(token:string,subject:string):string|null{
 try{
  const parts=token.split('.');if(parts.length!==3)return null;
  const raw=parts[1].replace(/-/g,'+').replace(/_/g,'/');const payload=JSON.parse(atob(raw.padEnd(Math.ceil(raw.length/4)*4,'=')));
  return payload.sub===subject&&typeof payload.session_id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.session_id)?payload.session_id:null;
 }catch{return null;}
}
export type BrokerageContextValue={objectDocumentPreview?:ObjectPreviewPorts;objectDocumentPartySave?:PartyIdentitySave;objectDocumentDraftVault?:ObjectDocumentDraftVault;roleDraftReview?:{client:RoleDraftClient;sellersForObject?:(objectId:string)=>readonly BrokerageChoice[];loadSellers?:(objectId:string,signal:AbortSignal)=>Promise<{archived:boolean;sellers:readonly BrokerageChoice[]}>;readOnly?:boolean};client:BrokerageClient;relations:readonly BrokerageChoice[];objects:readonly BrokerageChoice[];choicesForObject:(id:string)=>{bids:readonly BrokerageChoice[];deals:readonly BrokerageChoice[]};draftOnly?:boolean;readOnly?:boolean;draftVault?:BrokerageDraftVault;writeReview?:BrokerageWriteReview;loadBids?:(objectId:string,signal:AbortSignal)=>Promise<BrokerageChoice[]>};
const Context=createContext<BrokerageContextValue|null>(null);
type DirectoryRefresh={status:'loading'|'ready'|'error';refresh:()=>void};
const RefreshContext=createContext<DirectoryRefresh|null>(null);
export const useBrokerageDirectoryRefresh=()=>useContext(RefreshContext);
/** Explicit test injection only; no root production provider mounted. */
export function BrokerageReviewProvider({origin,value,children}:{origin:string;value:BrokerageContextValue;children:ReactNode}){
 const u=new URL(origin);if(u.origin!==origin||u.protocol!=='https:'||!u.hostname.endsWith('.invalid'))throw Error('Alleen synthetische review');
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useBrokerageReview=()=>useContext(Context);

/** Explicit candidate provider; root release gate remains false. */
export function BrokerageCandidateProvider({origin,value,children,directoryRefresh=null,roleCandidate=false}:{origin:string;value:BrokerageContextValue|null;children:ReactNode;directoryRefresh?:DirectoryRefresh|null;roleCandidate?:boolean}){
 if(value?.roleDraftReview&&(!roleCandidate||typeof value.roleDraftReview.loadSellers!=='function'))throw Error('Bemiddelingsrol uitsluitend in afzonderlijke kandidaat');
 if(value&&(origin!=='https://bitovastgoed.vercel.app'||value.draftOnly!==true||typeof value.loadBids!=='function'))throw Error('Onjuiste CRM-registerconfiguratie');
 return <RefreshContext.Provider value={directoryRefresh}><Context.Provider value={value}>{children}</Context.Provider></RefreshContext.Provider>;
}
