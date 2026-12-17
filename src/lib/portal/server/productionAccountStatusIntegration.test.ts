// @vitest-environment node
// Isolated in-memory integration test. No production credential, provider,
// database or network request is used. The production boundary is unmodified.
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {APPROVED_PRODUCTION_IDENTITY as id,APPROVED_PRODUCTION_BRANCH} from '../../../../portal-server/production-boundary.mjs';
import {makeProductionExternalServer} from '../../../../connect-hosting/production-server';
import {EXTERNAL_HTTP_PORTS,type ExternalHttpDbs} from './connectExternalComposition';
import {PRODUCTION_ACTIVATION_SQL} from './productionActivation';
import {ACCOUNT_STATUS_SQL} from './accountStatusDb';
import {LIVE_SESSION_SQL} from './identityVerifier';
import {RATE_BUDGET_SQL} from './connectRateLimit';
import {FRESH_LIVE_SQL} from './freshHistoryPorts';
const auth=vi.hoisted(()=>({getClaims:vi.fn(),getUser:vi.fn(),getUserById:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({auth:{getClaims:auth.getClaims,getUser:auth.getUser,admin:{getUserById:auth.getUserById}}})}));
const issuer='https://'+id.externalProjectRef+'.supabase.co/auth/v1';
const sub='10000000-0000-4000-8000-000000000001',sid='10000000-0000-4000-8000-000000000002',email='fixture@example.invalid',sha='a'.repeat(40);
const claims={iss:issuer,aud:'authenticated',role:'authenticated',sub,session_id:sid,exp:4102444800};
const user={id:sub,email,email_confirmed_at:'2020-01-01T00:00:00Z',is_anonymous:false};
function doc(n:number,title:string){const text='In-memory integration fixture: '+title;return {releaseId:'20000000-0000-4000-8000-00000000000'+n,version:1,hash:createHash('sha256').update(text).digest('hex'),title,text}}
const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:id.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:APPROVED_PRODUCTION_BRANCH,VERCEL_GIT_COMMIT_SHA:sha,BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT:sha,BITO_CONNECT_PRODUCTION_ENABLED:'true',BITO_CONNECT_PRODUCTION_CRM_REF:id.crmProjectRef,BITO_CONNECT_PRODUCTION_EXTERNAL_REF:id.externalProjectRef,BITO_CONNECT_PRODUCTION_ORIGIN:id.portalOrigin,BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST:id.crmPoolerHost,BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST:id.externalPoolerHost,BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED:'true',BITO_CONNECT_PRODUCTION_REGISTRATION_MODE:'regular',BITO_CONNECT_PRODUCTION_EXTERNAL_PUBLISHABLE_KEY:'sb_publishable_isolated_test',BITO_CONNECT_PRODUCTION_EXTERNAL_SECRET:'sb_secret_isolated_test',BITO_CONNECT_PRODUCTION_LEGAL_DOCUMENTS:JSON.stringify({terms:doc(1,'Voorwaarden'),privacy:doc(2,'Privacy')})};
const req=(token='a.b.c',origin=id.portalOrigin)=>new Request(id.portalOrigin+'/api/portal/account/status',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}});
const unexpectedFetch=vi.fn(async()=>{throw Error('Network forbidden in isolated tests')});
beforeEach(()=>{
 vi.resetAllMocks();vi.stubGlobal('fetch',unexpectedFetch);
 auth.getClaims.mockResolvedValue({data:{claims},error:null});
 auth.getUser.mockResolvedValue({data:{user},error:null});
 auth.getUserById.mockResolvedValue({data:{user},error:null});
});
afterEach(()=>{expect(unexpectedFetch).not.toHaveBeenCalled();vi.unstubAllGlobals()});
function fixture(patch:Record<string,string|undefined>={}){
 const row=(v:unknown)=>({rows:[v]});
 const dbs=Object.fromEntries(EXTERNAL_HTTP_PORTS.map(k=>[k,{query:vi.fn(async()=>{throw Error('Unexpected isolated DB query: '+k)})}])) as unknown as ExternalHttpDbs;
 const q=(k:keyof ExternalHttpDbs)=>vi.mocked(dbs[k].query);
 q('budget').mockResolvedValue(row({allowed:true}));q('session').mockResolvedValue(row({allowed:true}));
 q('status').mockResolvedValue(row({status:'in_beoordeling',toegang:false}));q('live').mockResolvedValue(row({allowed:true}));
 const activation=vi.fn(async()=>row({allowed:true}));const createActivationDb=vi.fn(()=>({query:activation}));const createDbs=vi.fn(()=>dbs);
 const trustedClientKey=vi.fn(async()=> '1'.repeat(64));
 const server=makeProductionExternalServer({env:{...env,...patch},createActivationDb,createDbs,trustedClientKey});
 return {server,activation,createActivationDb,createDbs,trustedClientKey,q};
}
describe('isolated full production account status route',()=>{
 it('passes a verified new applicant through the complete boundary and returns pending without CRM access',async()=>{
  const f=fixture(),r=await f.server(req());
  expect(r.status).toBe(200);expect(await r.json()).toEqual({ok:true,status:'in_beoordeling',toegang:false});
  expect(f.activation).toHaveBeenCalledExactlyOnceWith(PRODUCTION_ACTIVATION_SQL,[issuer]);
  expect(f.q('budget')).toHaveBeenCalledExactlyOnceWith(RATE_BUDGET_SQL,['portal','1'.repeat(64)]);
  expect(auth.getClaims).toHaveBeenCalledExactlyOnceWith('a.b.c');expect(auth.getUser).toHaveBeenCalledExactlyOnceWith('a.b.c');
  expect(f.q('session')).toHaveBeenCalledExactlyOnceWith(LIVE_SESSION_SQL,[sub,sid]);
  expect(f.q('status')).toHaveBeenCalledExactlyOnceWith(ACCOUNT_STATUS_SQL,[issuer,sub]);
  expect(f.q('live')).not.toHaveBeenCalled();expect(auth.getUserById).not.toHaveBeenCalled();
 });
 it('does not trust an approved CRM status without the separate live access decision',async()=>{
  const f=fixture();f.q('status').mockResolvedValue({rows:[{status:'goedgekeurd',toegang:true}]});f.q('live').mockResolvedValue({rows:[{allowed:false}]});
  const r=await f.server(req());expect(r.status).toBe(200);expect(await r.json()).toEqual({ok:true,status:'goedgekeurd',toegang:false});
  expect(auth.getUserById).toHaveBeenCalledExactlyOnceWith(sub);
  expect(f.q('live')).toHaveBeenCalledExactlyOnceWith(FRESH_LIVE_SQL,[issuer,sub,email]);
 });
 it('returns an approved status only when the independent checks also succeed',async()=>{
  const f=fixture();f.q('status').mockResolvedValue({rows:[{status:'goedgekeurd',toegang:true}]});
  const r=await f.server(req());expect(r.status).toBe(200);expect(await r.json()).toEqual({ok:true,status:'goedgekeurd',toegang:true});
 });
 it('denies a revoked session before any registration query',async()=>{
  const f=fixture();f.q('session').mockResolvedValue({rows:[{allowed:false}]});
  const r=await f.server(req());expect(r.status).toBe(401);expect(f.q('status')).not.toHaveBeenCalled();
 });
 it('denies a foreign issuer before any session or registration query',async()=>{
  const f=fixture();auth.getClaims.mockResolvedValue({data:{claims:{...claims,iss:'https://abcdefghijklmnopqrst.supabase.co/auth/v1'}},error:null});
  const r=await f.server(req());expect(r.status).toBe(401);expect(f.q('session')).not.toHaveBeenCalled();expect(f.q('status')).not.toHaveBeenCalled();
 });
 it('denies a closed activation before constructing application database ports',async()=>{
  const f=fixture();f.activation.mockResolvedValue({rows:[{allowed:false}]});
  expect((await f.server(req())).status).toBe(503);expect(f.createDbs).not.toHaveBeenCalled();expect(auth.getClaims).not.toHaveBeenCalled();
 });
 it('keeps the authoritative gate effective even after a successful cached composition',async()=>{
  const f=fixture();expect((await f.server(req())).status).toBe(200);f.activation.mockResolvedValue({rows:[{allowed:false}]});
  expect((await f.server(req())).status).toBe(503);expect(f.q('status')).toHaveBeenCalledTimes(1);expect(f.activation).toHaveBeenCalledTimes(2);
 });
 it('rejects invalid release configuration and tampered legal documents before any database connection',async()=>{
  for(const p of [{BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT:'b'.repeat(40)},{BITO_CONNECT_PRODUCTION_LEGAL_DOCUMENTS:'{}'}]){
   const f=fixture(p);expect((await f.server(req())).status).toBe(503);expect(f.createActivationDb).not.toHaveBeenCalled();expect(f.createDbs).not.toHaveBeenCalled();
  }
 });
 it('returns unavailable instead of treating a failed registration query as approval',async()=>{
  const f=fixture();f.q('status').mockRejectedValue(Error('isolated query failure'));const r=await f.server(req());
  expect(r.status).toBe(503);expect(await r.json()).toEqual({ok:false,reden:'niet_beschikbaar'});expect(f.q('live')).not.toHaveBeenCalled();
 });
 it('reports the response boundary without altering denied or failed account status responses',async()=>{
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try{
   const closed=fixture();closed.activation.mockResolvedValue({rows:[{allowed:false}]});
   const denied=await closed.server(req());expect(denied.status).toBe(503);expect(await denied.json()).toEqual({ok:false});
   expect(closed.createDbs).not.toHaveBeenCalled();expect(warn).toHaveBeenCalledExactlyOnceWith('[bito-connect] account_status_http_503','before_application');
   warn.mockClear();
   const failed=fixture();failed.q('status').mockRejectedValue(Error('isolated marker must not be logged'));
   const r=await failed.server(req());expect(r.status).toBe(503);expect(await r.json()).toEqual({ok:false,reden:'niet_beschikbaar'});
   expect(warn.mock.calls).toEqual([['[bito-connect] account_status_unavailable','status_query'],['[bito-connect] account_status_http_503','application']]);
  }finally{warn.mockRestore()}
 });
});
