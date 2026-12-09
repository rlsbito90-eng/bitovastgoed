// @vitest-environment node
import {describe,it,expect,vi,beforeEach} from 'vitest';
const provider=vi.hoisted(()=>({create:vi.fn(),claims:vi.fn(),user:vi.fn(),directory:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:provider.create}));
import {maakCompleteFreshExternalComposition,EXTERNAL_HTTP_PORTS,type ExternalHttpDbs} from './connectExternalComposition';
import {assertProductionQuery} from '../../../../portal-server/production-db.mjs';
import {readProductionPilotPolicy} from './productionPilotPolicy';
const externalRef='zyxwvutsrqponmlkjihg',crmRef='abcdefghijklmnopqrst',origin='https://connect.example.invalid',issuer='https://'+externalRef+'.supabase.co/auth/v1';
const subject='11111111-1111-4111-8111-111111111111',session='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333',version='44444444-4444-4444-8444-444444444444',proof='55555555-5555-4555-8555-555555555555',other='66666666-6666-4666-8666-666666666666';
const hash='a'.repeat(64),date='2026-12-09T12:00:00.000Z',party={naam:'Test Beleggingen B.V.',adres:'Fictieve straat 1',land:'Nederland',registratienummer:'TEST',vertegenwoordiger:'Testpersoon'};
const offer={id,revision:1,titel:'Fictieve bedrijfsruimte',regio:'Testregio',vastgoedtype:'Bedrijfsruimte',samenvatting:'Uitsluitend testgegevens',vraagprijs:500000,jaarhuur:40000,oppervlakte:250,verhuursituatie:null,strategie:null,presentatie:{adres:'Fictieve straat 1',media:[]},brochureBeschikbaar:true,privateCanary:'never-project'};
const req=(path:string,body?:unknown)=>new Request(origin+path,{method:'POST',headers:{Origin:origin,Authorization:'Bearer a.b.c',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
beforeEach(()=>{
 vi.resetAllMocks();
 provider.claims.mockResolvedValue({data:{claims:{iss:issuer,aud:'authenticated',role:'authenticated',sub:subject,session_id:session,exp:Math.floor(Date.now()/1000)+3600}},error:null});
 const user={id:subject,email:'pilot@example.invalid',email_confirmed_at:'2025-01-01T00:00:00Z'};
 provider.user.mockResolvedValue({data:{user},error:null});
 provider.directory.mockResolvedValue({data:{user},error:null});
 provider.create.mockImplementation((url:string,key:string)=>{
  expect(url).toBe('https://'+externalRef+'.supabase.co');
  if(key==='sb_publishable_synthetic')return {auth:{getClaims:provider.claims,getUser:provider.user}};
  if(key==='sb_secret_synthetic')return {auth:{admin:{getUserById:provider.directory}}};
  throw Error('Unexpected provider configuration');
 });
});
function setup(){
 let approved=false,liveSession=true,feeAccepted=false,ndaAccepted=false,platformAccepted=false,registered=false,invite=true;
 const events:{port:string;sql:string;values:readonly any[]}[]=[];
 const dbs=Object.fromEntries(EXTERNAL_HTTP_PORTS.map(port=>[port,{query:vi.fn(async(sql:string,values:readonly any[])=>{
  assertProductionQuery(port,sql,values,externalRef);events.push({port,sql,values});
  if(port==='budget')return {rows:[{allowed:true}]};
  if(port==='session'){expect(values).toEqual([subject,session]);return {rows:[{allowed:liveSession}]}};
  expect(values[0]).toBe(issuer);expect(values[1]).toBe(subject);
  if(port==='status')return {rows:[{status:approved?'goedgekeurd':'in_beoordeling',toegang:approved}]};
  if(port==='live')return {rows:[{allowed:approved}]};
  if(port==='onboarding'){
   const c=JSON.parse(values[2]);if(c.actie==='bevestigen')registered=true;
   return {rows:[{result:{accountRevision:0,versie:version,nummer:1,hash,tekst:'Synthetische NDA',geldigTot:null,toegang:false,status:registered?'registratieakkoord':'akkoord_verplicht',bewijs:registered?proof:null,datum:registered?date:null,partij:registered?party:null}}]};
  }
  if(port==='terms'){
   const c=JSON.parse(values[4]),kind=values[3];
   if(c.actie==='bevestigen'){if(c.hash!==hash)throw Error('terms_revision_conflict');if(kind==='platform')platformAccepted=true;else if(c.soort==='buyer_fee')feeAccepted=true;else ndaAccepted=true}
   const ok=kind==='platform'?platformAccepted:c.soort==='buyer_fee'?feeAccepted:ndaAccepted;
   return {rows:[{result:{...(kind==='platform'?{geldigTot:null}:{id:c.id,revision:c.revision,soort:c.soort}),versie:version,nummer:1,hash,tekst:'Synthetische voorwaarden',status:ok?'geaccepteerd':'akkoord_verplicht',bewijs:ok?proof:null,datum:ok?date:null}}]};
  }
  if(port==='offer'){
   if(!platformAccepted)return {rows:[]};
   if(sql.includes('offer_page'))return {rows:[{item:offer}]};
   if(sql.includes('offer_detail'))return {rows:values[3]===id&&ndaAccepted?[{item:offer}]:[]};
   if(sql.includes('brochure'))return {rows:values[3]===id&&ndaAccepted?[{data:new TextEncoder().encode('%PDF-TEST')}]:[]};
   return {rows:[]};
  }
  if(port==='action'){
   const c=JSON.parse(values[3]),target={ok:true,id:c.id,revision:c.revision};
   if(c.actie==='interesse')return {rows:[{result:{...target,bewijs:proof}}]};
   if(c.actie==='bezichtiging')return {rows:[{result:{...target,status:feeAccepted?'toegestaan':'fee_verplicht',bewijs:feeAccepted?proof:null,venster:{vanaf:'2026-12-10',tot:'2026-12-20'},momenten:feeAccepted?c.momenten:[],voorkeur:feeAccepted?c.voorkeur:null}}]};
   if(c.actie==='bod')return {rows:[{result:{...target,status:feeAccepted?'toegestaan':'fee_verplicht',vandaag:'2026-12-09',bewijs:feeAccepted?proof:null,bod:feeAccepted?c.bod:null}}]};
   throw Error('Unexpected action');
  }
  if(port==='receipt')return {rows:[{result:[]}]};
  if(port==='preferences')return {rows:[{result:{accountRevision:1,version:0,nieuwAanbod:false,weekoverzicht:false}}]};
  throw Error('Unexpected port');
 })}])) as ExternalHttpDbs;
 const server=maakCompleteFreshExternalComposition({crmProjectRef:crmRef,externalProjectRef:externalRef,crmOrigin:'https://crm.example.invalid',portalOrigin:origin,externalPublishableKey:'sb_publishable_synthetic',externalSecret:'sb_secret_synthetic'},dbs,async()=>hash,identity=>invite&&identity.subject===subject);
 return {server,events,approve(){approved=true},revoke(){approved=false},expireSession(){liveSession=false},removeInvite(){invite=false}};
}
describe('closed synthetic external journey using real HTTP composition',()=>{
 it('registration, approval, versioned NDA, scoped offer, fee-gated viewing and bid, revocation',async()=>{
  const x=setup();
  const post=async(path:string,body?:unknown,expected=200)=>{const r=await x.server(req('/api/portal/'+path,body));expect(r.status,path).toBe(expected);expect(r.headers.get('Cache-Control')).toContain('no-store');return r};
  expect(await(await post('account/status')).json()).toMatchObject({status:'in_beoordeling',toegang:false});
  await post('aanbod',undefined,403);
  expect(await(await post('akkoorden/registratie',{actie:'lezen'})).json()).toMatchObject({status:'akkoord_verplicht',toegang:false});
  expect(await(await post('akkoorden/registratie',{actie:'bevestigen',versie:version,hash,accountRevision:0,partij:party,bevoegd:true,akkoord:true})).json()).toMatchObject({status:'registratieakkoord',bewijs:proof,toegang:false});
  x.approve();expect(await(await post('account/status')).json()).toMatchObject({status:'goedgekeurd',toegang:true});
  await post('akkoorden/platform',{actie:'bevestigen',versie:version,hash:'b'.repeat(64),bevoegd:true,akkoord:true},409);
  expect(await(await post('akkoorden/platform',{actie:'bevestigen',versie:version,hash,bevoegd:true,akkoord:true})).json()).toMatchObject({status:'geaccepteerd',bewijs:proof});
  const list=await(await post('aanbod')).json();expect(list.items).toHaveLength(1);expect(list.items[0].presentatie.adres).toBeNull();expect(list.items[0].privateCanary).toBeUndefined();
  await post('aanbod/detail?id='+id,undefined,404);
  await post('akkoorden/object',{actie:'bevestigen',id,revision:1,soort:'object_nda',versie:version,hash,bevoegd:true,akkoord:true});
  expect(await(await post('aanbod/detail?id='+id)).json()).toMatchObject({item:{id,presentatie:{adres:'Fictieve straat 1'}}});
  await post('aanbod/detail?id='+other,undefined,404);
  expect((await post('aanbod/brochure?id='+id+'&revision=1')).headers.get('Content-Type')).toBe('application/pdf');
  expect(await(await post('voorwaarden',{actie:'interesse',id,revision:1})).json()).toMatchObject({bewijs:proof});
  const viewing={actie:'bezichtiging',id,revision:1,momenten:[{datum:'2026-12-11',tijd:'10:00'}],voorkeur:''};
  expect(await(await post('voorwaarden',viewing)).json()).toMatchObject({status:'fee_verplicht',bewijs:null});
  const bid={actie:'bod',id,revision:1,requestId:other,bevestigd:true,bod:{bedrag:475000,karakter:'indicatief',kosten:'kk',financiering:'ja',dd:'ja',geldigTot:'2026-12-20',levering:null,voorwaarden:'Synthetisch'}};
  expect(await(await post('voorwaarden',bid)).json()).toMatchObject({status:'fee_verplicht',bewijs:null});
  await post('akkoorden/object',{actie:'bevestigen',id,revision:1,soort:'buyer_fee',versie:version,hash,bevoegd:true,akkoord:true});
  expect(await(await post('voorwaarden',viewing)).json()).toMatchObject({status:'toegestaan',bewijs:proof});
  expect(await(await post('voorwaarden',bid)).json()).toMatchObject({status:'toegestaan',bewijs:proof,bod:bid.bod});
  expect(await(await post('akkoorden/historie',{cursor:null})).json()).toMatchObject({items:[],nextCursor:null});
  expect(await(await post('voorkeuren',{actie:'lezen'})).json()).toMatchObject({nieuwAanbod:false,weekoverzicht:false});
  x.revoke();await post('aanbod',undefined,403);x.approve();x.expireSession();await post('aanbod',undefined,401);
  expect(new Set(x.events.map(e=>e.port))).toEqual(new Set(EXTERNAL_HTTP_PORTS.filter(k=>k!=='seller')));
 });
 it('uninvited verified session cannot create a registration or reach domain SQL',async()=>{const x=setup();x.removeInvite();for(const path of ['account/status','aanbod','akkoorden/registratie','voorkeuren'])expect((await x.server(req('/api/portal/'+path))).status).toBe(401);expect(x.events.every(e=>['session','budget'].includes(e.port))).toBe(true)});
});
