import {createClient} from '@supabase/supabase-js';
import {offlineDemoClient} from '../../src/lib/demo/offlineSupabase';
import {isolatedAuthOrigin} from '../full-crm-transport.mjs';

declare const __BITO_FULL_CRM_CONFIG__: {url:string;publishableKey:string;subject:string;origin:string;objectId:string;relationId:string;sellerId:string};
const cfg=__BITO_FULL_CRM_CONFIG__;
if(location.origin!==cfg.origin||cfg.url!==isolatedAuthOrigin||cfg.subject!=='c59ae12b-6864-480d-8933-08d4a7ee9c7d')throw Error('Isolated full CRM preview only');
const email='connect-crm-test@example.invalid';
const created_at='2026-01-01T10:00:00Z';
// Source rows are deliberately fictitious, not a read of public CRM tables.
// Do not use any existing browser-local demo rows.
localStorage.setItem('bito.crm.offline-preview.v1',JSON.stringify({
 user_roles:[{user_id:cfg.subject,role:'admin'}],
 objecten:[{id:cfg.objectId,objectnaam:'SYNTHETISCH - Connect acceptatiedossier',adres:'Teststraat 1',plaats:'Testplaats',provincie:'Noord-Brabant',type_vastgoed:'bedrijfsruimte',status:'beschikbaar',vraagprijs:500000,huurinkomsten:40000,oppervlakte:250,anoniem:true,is_archived:false,verkoper_relatie_id:cfg.sellerId,eigenaar_relatie_id:cfg.sellerId,created_at}],
 relaties:[{id:cfg.relationId,bedrijfsnaam:'SYNTHETISCH - Connect testinvesteerder',contactpersoon:'Fictieve Investeerder',email:'connect-investor-test@example.invalid',type_partij:'belegger',lead_status:'warm',created_at},{id:cfg.sellerId,bedrijfsnaam:'SYNTHETISCH - Connect testverkoper',contactpersoon:'Fictieve Verkoper',email:'connect-seller-test@example.invalid',type_partij:'eigenaar',lead_status:'warm',created_at}],
 // Synthetic native bid snapshot, independently read from the closed rehearsal on 2026-12-05.
 // This is NOT a hosted native CRM read. Connect activity/receipt endpoints remain authoritative.
 biedingen:[{"id":"cc6554b7-e2ab-4867-96b3-0eb365ede5d3","object_id":"b1700000-0000-4000-8000-000000000001","relatie_id":"b1700000-0000-4000-8000-000000000010","bedrag":475000,"currency":"EUR","bieddatum":"2026-12-03","status":"ontvangen","offer_type":"indicatief","bod_karakter":"indicatief","richting":"van_koper","kosten_type":"kk","financieringsvoorbehoud":"nader_te_bepalen","dd_voorbehoud":"ja","geldig_tot":"2026-12-05","created_at":"2026-12-03T22:57:40.139282Z","updated_at":"2026-12-03T22:57:40.139282Z","notities":"SYNTHETISCH - lokaal getoonde momentopname van het testbod; geen live uitlezing."}],
 relatie_contactpersonen:[],taken:[],deals:[],zoekprofielen:[],object_huurders:[],object_documenten:[],object_fotos:[],object_huur_metrics:[],deal_objecten:[],deal_kandidaten:[],jaar_doelen:[],referentie_objecten:[],deal_referenties:[],object_referenties:[],object_pipeline:[],pipelines:[],pipeline_stages:[],contact_moments:[]
}));
const provider=createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const exact=(s:any)=>s?.user?.id===cfg.subject&&s.user.email===email&&!!s.user.email_confirmed_at&&s.user.is_anonymous!==true;
const unsupported=async()=>({data:null,error:new Error('Alleen-lezen fictieve CRM-acceptatie')});
const writes=new Set(['insert','update','delete','upsert']);
function readonlyQuery(q:any):any{
 return new Proxy(q,{get(target,key){
  if(typeof key==='string'&&writes.has(key))return ()=>{throw Error('CRM-brongegevens zijn alleen-lezen in deze proef');};
  const v=Reflect.get(target,key,target);
  if(typeof v!=='function')return v;
  return (...args:any[])=>{const r=v.apply(target,args);return r===target?readonlyQuery(r):r;};
 }});
}
export const supabase={
 ...offlineDemoClient,
 from:(table:string)=>readonlyQuery(offlineDemoClient.from(table)),
 rpc:async()=>({data:null,error:null}),
 auth:{
  ...offlineDemoClient.auth,
  onAuthStateChange(cb:any){return provider.auth.onAuthStateChange((event,s)=>cb(event,exact(s)?s:null));},
  async getSession(){const r=await provider.auth.getSession();return {data:{session:exact(r.data.session)?r.data.session:null},error:r.error};},
  async getUser(){const r=await provider.auth.getUser();const u=r.data.user;return {data:{user:exact({user:u})?u:null},error:r.error};},
  async signInWithPassword(input:{email:string;password:string}){
   if(input.email.trim().toLowerCase()!==email)return unsupported();
   const r=await provider.auth.signInWithPassword({email,password:input.password});
   if(r.error)return r;
   if(!exact(r.data.session)){await provider.auth.signOut({scope:'local'});return unsupported();}
   return r;
  },
  async signOut(){return provider.auth.signOut({scope:'local'});},
  signUp:unsupported,signInWithOAuth:unsupported,signInWithPasskey:unsupported,signInAnonymously:unsupported,
  refreshSession:unsupported,getClaims:unsupported,resetPasswordForEmail:unsupported,updateUser:unsupported
 }
};
