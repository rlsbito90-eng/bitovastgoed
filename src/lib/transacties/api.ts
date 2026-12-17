import { useEffect,useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { TRANSACTIONS_ENABLED } from './feature';
import { transactionListSchema,transactionSnapshotSchema } from './contract';

// Planned same-origin route. No credentials in configuration, no fallback to legacy tables.
const root='/api/crm/transacties/v1';
class TransactionRequestError extends Error {
 constructor(readonly status:number){super('Transactieverzoek niet beschikbaar');}
}
async function request(path:string,token:string,signal:AbortSignal):Promise<unknown>{
 const response=await fetch(root+path,{headers:{Accept:'application/json',Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',redirect:'error',signal});
 if(!response.ok)throw new TransactionRequestError(response.status);
 if(!response.headers.get('content-type')?.includes('application/json'))throw new TransactionRequestError(503);
 return response.json();
}
type Result<T>={kind:'disabled'|'loading'|'forbidden'|'unavailable'|'error'}|{kind:'ready';data:T};
function useTransactionResource<T>(path:string,parse:(data:unknown)=>T,refresh:number):Result<T>{
 const {session,heeftToegang,loading}=useAuth();
 const token=session?.access_token;
 const key=TRANSACTIONS_ENABLED && heeftToegang && token && !loading ? path+'|'+refresh : null;
 const [result,setResult]=useState<{key:string;token:string;result:Result<T>}|null>(null);
 useEffect(()=>{
  if(!key||!token)return;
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
 if(!key||!token)return {kind:'forbidden'};
 return result?.key===key&&result.token===token?result.result:{kind:'loading'};
}
const parseList=(v:unknown)=>transactionListSchema.parse(v);
const parseSnapshot=(v:unknown)=>transactionSnapshotSchema.parse(v);
export function useTransactionList(query:string,refresh:number){return useTransactionResource('/list'+(query?'?'+query:''),parseList,refresh);}
export function useTransactionSnapshot(id:string,refresh:number){return useTransactionResource('/'+encodeURIComponent(id),parseSnapshot,refresh);}
