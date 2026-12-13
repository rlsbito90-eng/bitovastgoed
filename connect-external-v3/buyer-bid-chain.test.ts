// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {maakAgreementHttp} from '../src/lib/portal/server/agreementHttp';
import {maakAgreementClient} from '../portal/agreementContract';
import type {BidDraft} from '../portal/bidContract';
const require=createRequire(import.meta.url),postgres=require('../portal-server/node_modules/postgres');
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',id='40000000-0000-4000-8000-000000000001';
const requestId=(n:number)=>'60000000-0000-4000-8000-'+String(n).padStart(12,'0');
async function expand(file:string):Promise<string>{const raw=await readFile(file,'utf8');let out='';for(const line of raw.split('\n')){if(line.startsWith('\\ir ')){out+=await expand(resolve(dirname(file),line.slice(4).trim()));continue}if(line.startsWith('\\set '))continue;out+=line+'\n'}return out;}
describe.skipIf(process.env.BITO_SELLER_CHAIN_CI!=='1')('structured buyer conditions, actual HTTP and candidate SQL',()=>{
 it('preserves exact structured conditions in central CRM insert and immutable receipt, rejects tampering and duplicates',async()=>{
  if(process.env.CI!=='true'||process.env.PGHOST!=='127.0.0.1'||process.env.PGDATABASE!=='portal_ci'||!/^\d+$/.test(process.env.PGPORT??''))throw Error('Disposable localhost CI required');
  const sql=postgres({host:process.env.PGHOST,port:Number(process.env.PGPORT),database:'portal_ci',username:process.env.PGUSER,password:process.env.PGPASSWORD,max:1,prepare:false});
  try{
   await sql.unsafe(await expand(resolve('connect-external-v3/buyer-bid-fixture.sql'))).simple();
   const handler=maakAgreementHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='internal'?internalIssuer:externalIssuer,subject:token==='b'?'buyer-b':'buyer-a',emailVerified:true}),execute:async(identity,cmd)=>{
    await sql.unsafe('savepoint buyer_http');
    try{await sql.unsafe('set local role buyer_v3_ci_executor');const rows=await sql.unsafe('select bito_portal_private.runtime_bid_api($1::text,$2::text,$3::text::jsonb) result',[identity.issuer,identity.subject,JSON.stringify(cmd)]);await sql.unsafe('reset role');await sql.unsafe('release savepoint buyer_http');return rows[0].result}catch(e){await sql.unsafe('rollback to savepoint buyer_http');await sql.unsafe('release savepoint buyer_http');throw e}
   }});
   const send=((path:string,init:RequestInit)=>{const h=new Headers(init.headers);h.set('Origin',origin);return handler(new Request(origin+path,{...init,headers:h}))}) as typeof fetch;
   const client=maakAgreementClient(async()=> 'a',send),other=maakAgreementClient(async()=> 'b',send);
   const state=await client.bidStatus!(id,1);expect(state.gestructureerdeVoorwaarden).toBe(true);
   const d=new Date();d.setUTCDate(d.getUTCDate()+30);const date=d.toISOString().slice(0,10);
   const bod:BidDraft={bedrag:1325000,karakter:'formeel',kosten:'kk',financiering:'geen',dd:'ja',geldigTot:date,levering:null,voorwaarden:'',extraVoorwaarden:[{type:'overig',karakter:'voorbehoud',juridischKarakter:'opschortend',toelichting:'75% voorverkoop',deadline:date},{type:'lege_oplevering',karakter:'transactiebepaling',toelichting:'Vrij van huur en gebruik',deadline:null}]};
   expect((await other.bid!(id,1,requestId(1),bod)).bewijs).toBeNull();
   expect((await sql`select count(*)::int n from public.biedingen`)[0].n).toBe(0);
   const first=await client.bid!(id,1,requestId(1),bod);expect(first.bod).toEqual(bod);
   expect(await client.bid!(id,1,requestId(1),bod)).toEqual(first);
   await expect(client.bid!(id,1,requestId(1),{...bod,extraVoorwaarden:[]})).rejects.toThrow();
   await expect(client.bid!(id,2,requestId(2),bod)).rejects.toThrow();
   const row=(await sql`select extra_voorwaarden,status,richting from public.biedingen`)[0];expect(row).toMatchObject({extra_voorwaarden:bod.extraVoorwaarden,status:'ontvangen',richting:'van_koper'});
   const receipt=(await sql`select submitted_payload from bito_portal_private.bid_receipts`)[0];expect(receipt.submitted_payload).toEqual(bod);
   const invalid={...bod,extraVoorwaarden:[{type:'overig',karakter:'voorbehoud',toelichting:'',deadline:null}]};
   await expect(client.bid!(id,1,requestId(3),invalid as BidDraft)).rejects.toThrow();
   // Direct execute-only SQL boundary must also reject invalid requests.
   await sql.unsafe('savepoint invalid_direct');await sql.unsafe('set local role buyer_v3_ci_executor');
   await expect(sql.unsafe('select bito_portal_private.runtime_bid_api($1,$2,$3::text::jsonb)',[externalIssuer,'buyer-a',JSON.stringify({actie:'bod',id,revision:1,requestId:requestId(3),bod:invalid,bevestigd:true})])).rejects.toThrow();
   await sql.unsafe('rollback to savepoint invalid_direct');await sql.unsafe('release savepoint invalid_direct');
   await client.bid!(id,1,requestId(4),{...bod,extraVoorwaarden:[]});await client.bid!(id,1,requestId(5),{...bod,extraVoorwaarden:null});
   const rows=await sql`select extra_voorwaarden from public.biedingen order by extra_voorwaarden is null, jsonb_array_length(extra_voorwaarden)`;expect(rows.map((r:{extra_voorwaarden:unknown})=>r.extra_voorwaarden)).toEqual([[],bod.extraVoorwaarden,null]);
   expect((await sql`select count(*)::int n from public.object_pipeline`)[0].n).toBe(1);
   await sql.unsafe('rollback');expect((await sql`select to_regnamespace('buyer_v3_fixture') present`)[0].present).toBeNull();
   console.log('PASS structured buyer terms: fee gate, exact CRM/receipt, idempotency, invalid payload, unknown vs none, rollback');
  }finally{await sql.unsafe('rollback').catch(()=>{});await sql.end()}
 },30000);
});
