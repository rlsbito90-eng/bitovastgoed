import {describe,it,expect,vi} from 'vitest';
import {maakDatabaseAccountStatus,ACCOUNT_STATUS_SQL} from './accountStatusDb';
const config={enabled:true,portalIssuer:'https://portal.example.invalid',crmIssuer:'https://crm.example.invalid'};
const identity={issuer:config.portalIssuer,subject:'subject-a',emailVerified:true};
function setup(){
 const db={query:vi.fn(async(_sql:string,_values:readonly string[]):Promise<{rows:readonly unknown[]}>=>
  ({rows:[{status:'in_beoordeling',toegang:false,internalId:'never-return'}]}))};
 const leesConfig=vi.fn(async()=>config);
 const verifieerPortalToken=vi.fn(async()=>identity);
 return {db,leesConfig,verifieerPortalToken,status:maakDatabaseAccountStatus({db,leesConfig,verifieerPortalToken})};
}
describe('database account-status adapter',()=>{
 it('binds verified identity and projects only external status',async()=>{
  const {db,status}=setup();
  expect(await status('token')).toEqual({ok:true,status:'in_beoordeling',toegang:false});
  expect(db.query).toHaveBeenCalledWith(ACCOUNT_STATUS_SQL,[identity.issuer,identity.subject]);
 });
 it('denies wrong issuer, unverified identity and disabled configuration before querying',async()=>{
  const {db,status,verifieerPortalToken,leesConfig}=setup();
  verifieerPortalToken.mockResolvedValue({...identity,issuer:config.crmIssuer});
  expect(await status('token')).toEqual({ok:false,reden:'geen_toegang'});
  verifieerPortalToken.mockResolvedValue({...identity,emailVerified:false});
  expect(await status('token')).toEqual({ok:false,reden:'geen_toegang'});
  leesConfig.mockResolvedValue({...config,enabled:false});
  expect(await status('token')).toEqual({ok:false,reden:'niet_beschikbaar'});
  expect(db.query).not.toHaveBeenCalled();
 });
 it('never grants access to a revoked account even on inconsistent response',async()=>{
  const {db,status}=setup();
  db.query.mockResolvedValue({rows:[{status:'ingetrokken',toegang:true}]});
  expect(await status('token')).toEqual({ok:true,status:'ingetrokken',toegang:false});
 });
 it('fails closed on invalid result or database outage',async()=>{
  const {db,status}=setup();
  db.query.mockResolvedValue({rows:[]});
  expect(await status('token')).toEqual({ok:false,reden:'niet_beschikbaar'});
  db.query.mockRejectedValue(new Error('private connection details'));
  expect(await status('token')).toEqual({ok:false,reden:'niet_beschikbaar'});
 });
 it('checks current legal authority before exposing approved account access',async()=>{
  const {db,leesConfig,verifieerPortalToken}=setup();
  const controleerActueleToegang=vi.fn(async(_identity:typeof identity)=>true);
  const status=maakDatabaseAccountStatus({db,leesConfig,verifieerPortalToken,controleerActueleToegang});
  db.query.mockResolvedValue({rows:[{status:'goedgekeurd',toegang:true}]});
  expect(await status('token')).toEqual({ok:true,status:'goedgekeurd',toegang:true});
  expect(controleerActueleToegang).toHaveBeenCalledWith(identity);
  controleerActueleToegang.mockResolvedValue(false);
  expect(await status('token')).toEqual({ok:true,status:'goedgekeurd',toegang:false});
  controleerActueleToegang.mockRejectedValue(new Error('current access unavailable'));
  expect(await status('token')).toEqual({ok:false,reden:'niet_beschikbaar'});
 });
 it('does not require approved-account checks for initial registration or suspended accounts',async()=>{
  const {db,leesConfig,verifieerPortalToken}=setup();
  const controleerActueleToegang=vi.fn(async()=>{throw Error('unexpected approval check');});
  const status=maakDatabaseAccountStatus({db,leesConfig,verifieerPortalToken,controleerActueleToegang});
  expect(await status('token')).toEqual({ok:true,status:'in_beoordeling',toegang:false});
  db.query.mockResolvedValue({rows:[{status:'opgeschort',toegang:true}]});
  expect(await status('token')).toEqual({ok:true,status:'opgeschort',toegang:false});
  expect(controleerActueleToegang).not.toHaveBeenCalled();
 });
});
