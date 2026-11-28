import {describe,it,expect,vi} from 'vitest';
import {maakAanbodHttpHandlers} from './aanbodHttp';
const origin='https://invest.example.invalid';
const request=(path:string,authorization='Bearer test.token',o=origin)=>new Request(origin+path,{method:'POST',headers:{Origin:o,Authorization:authorization}});
function setup(){
 const workflow={lijst:vi.fn(async()=>({ok:true as const,items:[],nextCursor:null})),detail:vi.fn(async()=>({ok:false as const,reden:'niet_gevonden'}))};
 const allowRequest=vi.fn(async()=>true);
 return {workflow,allowRequest,handlers:maakAanbodHttpHandlers({workflow,allowRequest,portalOrigin:origin})};
}
describe('aanbod HTTP boundary',()=>{
 it('requires origin and token before calling list',async()=>{
  const {workflow,handlers}=setup();
  expect((await handlers.lijst(request('/api/portal/aanbod',''))).status).toBe(401);
  expect((await handlers.lijst(request('/api/portal/aanbod','Bearer test.token','https://other.example.invalid'))).status).toBe(403);
  expect(workflow.lijst).not.toHaveBeenCalled();
 });
 it('caps page size on server and prevents cache',async()=>{
  const {workflow,handlers}=setup();const res=await handlers.lijst(request('/api/portal/aanbod?cursor=next'));
  expect(res.status).toBe(200);expect(res.headers.get('Cache-Control')).toContain('no-store');
  expect(workflow.lijst).toHaveBeenCalledWith('test.token',{cursor:'next',limit:24});
 });
 it('does not allow caller-supplied relationship or page size',async()=>{
  const {workflow,handlers}=setup();
  expect((await handlers.lijst(request('/api/portal/aanbod?relatieId=other&limit=9999'))).status).toBe(400);
  expect(workflow.lijst).not.toHaveBeenCalled();
 });
 it('hides unavailable detail and denies throttled access',async()=>{
  const {handlers,allowRequest,workflow}=setup();
  expect((await handlers.detail(request('/api/portal/aanbod/detail?id=other'))).status).toBe(404);
  allowRequest.mockResolvedValue(false);
  expect((await handlers.detail(request('/api/portal/aanbod/detail?id=other'))).status).toBe(429);
  expect(workflow.detail).toHaveBeenCalledTimes(1);
 });
});
