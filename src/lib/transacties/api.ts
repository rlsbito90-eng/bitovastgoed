import { useCallback,useEffect,useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { TRANSACTIONS_ENABLED } from './feature';
import { transactionListSchema,transactionSnapshotSchema,transactionIdSchema,commandReceiptSchema,transactionStartListSchema,transactionStartReceiptSchema,type TransactionCommand,type TransactionStartRequest } from './contract';

// Planned same-origin route. No credentials in configuration, no fallback to legacy tables.
const root='/api/crm/transacties/v1';
export class TransactionRequestError extends Error {
 constructor(readonly status:number){super('Transactieverzoek niet beschikbaar');}
}
async function request(path:string,token:string,signal?:AbortSignal,command?:TransactionCommand|TransactionStartRequest):Promise<unknown>{
 const response=await fetch(root+path,{method:command?'POST':'GET',headers:{Accept:'application/json',Authorization:'Bearer '+token,...(command?{'Content-Type':'application/json'}:{})},...(command?{body:JSON.stringify(command)}:{}),cache:'no-store',credentials:'omit',redirect:'error',signal});
 if(!response.ok)throw new TransactionRequestError(response.status);
 if(!response.headers.get('content-type')?.includes('application/json'))throw new TransactionRequestError(503);
 return response.json();
}
type Result<T>={kind:'disabled'|'loading'|'forbidden'|'unavailable'|'error'}|{kind:'ready';data:T};
function useTransactionResource<T>(path:string|null,parse:(data:unknown)=>T,refresh:number):Result<T>{
 const {session,heeftToegang,loading}=useAuth();
 const token=session?.access_token;
 const key=TRANSACTIONS_ENABLED && heeftToegang && token && !loading && path!==null ? path+'|'+refresh : null;
 const [result,setResult]=useState<{key:string;token:string;result:Result<T>}|null>(null);
 useEffect(()=>{
  if(!key||!token||path===null)return;
  const controller=new AbortController();
  const publish=(next:Result<T>)=>{if(!controller.signal.aborted)setResult({key,token,result:next});};
  request(path,token,controller.signal).then(data=>publish({kind:'ready',data:parse(data)})).catch(err=>{
   if(controller.signal.aborted)return;
   if(err instanceof TransactionRequestError){
    publish({kind:[401,403].includes(err.status)?'forbidden':[404,503].includes(err.status)?'unavailable':'error'});
   }else publish({kind:'error'});
  });
  return ()=>controller.abort();
 },[key,token,path,parse]);
 if(!TRANSACTIONS_ENABLED)return {kind:'disabled'};
 if(loading)return {kind:'loading'};
 if(path===null)return {kind:'error'};
 if(!key||!token)return {kind:'forbidden'};
 return result?.key===key&&result.token===token?result.result:{kind:'loading'};
}
export function useTransactionList(query:string,refresh:number){
 const parse=useCallback((v:unknown)=>{
  const list=transactionListSchema.parse(v);const params=new URLSearchParams(query);
  const object=params.get('object_id'),deal=params.get('deal_id'),phase=params.get('phase');
  const ids=new Set<string>();
  for(const item of list.items){
   if(ids.has(item.transaction_id)||(object&&item.object_id!==object.toLowerCase())||(deal&&item.deal_id!==deal.toLowerCase())||(phase&&item.phase!==phase))throw new Error('Dossierscope wijkt af');
   ids.add(item.transaction_id);
  }
  if(list.next_cursor!==null&&list.next_cursor!==list.items[list.items.length-1]?.transaction_id)throw new Error('Ongeldige paginering');
  return list;
 },[query]);
 return useTransactionResource('/list'+(query?'?'+query:''),parse,refresh);
}
export function useTransactionSnapshot(id:string,refresh:number){
 const valid=transactionIdSchema.safeParse(id).success;
 const parse=useCallback((v:unknown)=>{
  const snapshot=transactionSnapshotSchema.parse(v);
  if(snapshot.transaction.id!==id.toLowerCase())throw new Error('Dossieridentiteit wijkt af');
  return snapshot;
 },[id]);
 return useTransactionResource(valid?'/'+encodeURIComponent(id):null,parse,refresh);
}
export async function postTransactionCommand(id:string,token:string,command:TransactionCommand){
 if(!TRANSACTIONS_ENABLED||!transactionIdSchema.safeParse(id).success||!token)throw new TransactionRequestError(403);
 const receipt=commandReceiptSchema.parse(await request('/'+encodeURIComponent(id)+'/command',token,undefined,command));
 if(receipt.transaction_id!==id.toLowerCase()||receipt.request_id!==command.request_id||receipt.revision!==command.revision+1)throw new Error('Onbevestigde wijziging');
 return receipt;
}

export function useTransactionStartCandidates(dealId:string,refresh:number){
 const {isAdmin}=useAuth();
 const parse=useCallback((value:unknown)=>{
  const result=transactionStartListSchema.parse(value);
  if(result.deal_id!==dealId.toLowerCase())throw new Error('Dealselectie wijkt af');
  return result;
 },[dealId]);
 return useTransactionResource(isAdmin&&transactionIdSchema.safeParse(dealId).success?'/start?'+new URLSearchParams({deal_id:dealId}).toString():null,parse,refresh);
}
export async function postTransactionStart(token:string,payload:TransactionStartRequest){
 if(!TRANSACTIONS_ENABLED||!token)throw new TransactionRequestError(403);
 const receipt=transactionStartReceiptSchema.parse(await request('/start',token,undefined,payload));
 if(receipt.request_id!==payload.request_id)throw new Error('Onbevestigde dossierstart');
 return receipt;
}
