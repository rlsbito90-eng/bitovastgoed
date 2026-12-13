// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakTypedRuntimePort} from './typedRuntimePort';
import {TYPED_RUNTIME_SQL} from '../../../../portal-server/production-typed-runtime-queries.mjs';
import {typedSelection,typedConfigWorkspace,matchesTypedCommand,STANDARD_TYPED_PAYMENT,maakTypedObjectConfigClient,type TypedConfigWorkspace} from '../typedObjectConfigReview';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={publicationId:id(1),objectId:id(2)},context={roleRevision:1,operatorRevision:1,side:'verkoper' as const,buyerReleaseId:null};
const selection={schema:'typed_v1' as const,...scope,roleRevision:1,operatorRevision:1,side:'verkoper' as const,clauses:[],fee:{vereist:false as const}};
const w:TypedConfigWorkspace={...scope,publicationRevision:2,configRevision:1,legalContext:context,available:[],config:{revision:1,selection,sources:[],nda:null,fee:null,current:true,reviewed:false}};
const save={actie:'opslaan' as const,...scope,expectedPublicationRevision:2,expectedConfigRevision:0,selection};
const internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',origin='https://crm.example.invalid';
describe('typed object config review contract',()=>{
 it('rejects legacy schema and buyer fee for seller-side',()=>{
  expect(typedSelection.safeParse({clauses:[],fee:{vereist:false}}).success).toBe(false);
  const fee={vereist:true,percentageBp:150,voor:['bod'],releaseId:id(5),values:{transaction_scope:'Fictieve propositie',buyer_work:'Fictieve opdracht',fee_bp:150,fee_basis:'Koopsom',payment:STANDARD_TYPED_PAYMENT}};
  expect(typedSelection.safeParse({...selection,fee}).success).toBe(false);
  expect(typedSelection.safeParse({...selection,side:'koper',fee}).success).toBe(true);
  expect(typedSelection.safeParse({...selection,side:'koper',fee:{...fee,values:{...fee.values,payment:'Maatwerk'}}}).success).toBe(false);
  expect(typedConfigWorkspace.safeParse({...w,legalContext:{...context,roleRevision:2}}).success).toBe(false);
 });
 it('binds exact save to scope and current revision',()=>{
  expect(matchesTypedCommand(save,w)).toBe(true);
  expect(matchesTypedCommand(save,{...w,config:{...w.config!,selection:{...selection,fee:{vereist:false},roleRevision:2}}})).toBe(false);
  expect(matchesTypedCommand(save,{...w,config:{...w.config!,current:false}})).toBe(false);
 });
 it('accepts fixture transport only with a verified session and preserves default closure',async()=>{
  const port=vi.fn(async()=>w),legacy=vi.fn(async()=>{throw Error('legacy must not be used');});
  const base={internalIssuer,externalIssuer,origin,allowRequest:async()=>true,verify:async()=>({issuer:internalIssuer,subject:id(9),sessionId:id(10),emailVerified:true}),execute:async()=>({}),objectConfig:legacy};
  const handler=maakInternalPublicationHttp({...base,typedObjectConfigReview:port});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakTypedObjectConfigClient(async()=>'fixture',send);
  expect(await client(save)).toEqual(w);
  expect(port).toHaveBeenCalledWith(id(9),id(10),save);
  expect(legacy).not.toHaveBeenCalled();
  const request=(host:string)=>new Request(host+'/api/internal/connect/objectvoorwaarden',{method:'POST',headers:{Origin:host,Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify(save)});
  const closed=maakInternalPublicationHttp({...base,origin:'https://crm.example.com',typedObjectConfigReview:port});
  expect((await closed(request('https://crm.example.com'))).status).toBe(403);
  const missing=maakInternalPublicationHttp({...base,verify:async()=>({issuer:internalIssuer,subject:id(9),emailVerified:true}),typedObjectConfigReview:port});
  expect((await missing(request(origin))).status).toBe(403);
  expect((await maakInternalPublicationHttp({...base,objectConfig:undefined})(request(origin))).status).toBe(503);
  expect(port).toHaveBeenCalledTimes(1);
 });
});

it('passes only fixed actor/session-bound commands through the actual typed port',async()=>{
 const legal={query:vi.fn(async()=>({rows:[{result:w}]}))},pub={query:vi.fn(async()=>({rows:[]}))};
 const port=maakTypedRuntimePort(legal,pub);
 expect(await port.config(id(9),id(10),save)).toEqual(w);
 expect(legal.query).toHaveBeenCalledWith(TYPED_RUNTIME_SQL.config,[id(9),id(10),JSON.stringify(save)]);
 await expect(port.config(id(9),'',save)).rejects.toThrow();
 expect(legal.query).toHaveBeenCalledTimes(1);expect(pub.query).not.toHaveBeenCalled();
 expect(()=>maakTypedRuntimePort(legal,legal)).toThrow();
});
