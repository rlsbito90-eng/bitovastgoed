import { describe,it,expect,vi } from 'vitest';
import { maakAccountHttpHandlers } from './accountHttp';
const portal='https://invest.example.invalid',crm='https://crm.example.invalid';
const accountId='00000000-0000-4000-8000-000000000001';
function setup(){
  const workflow={registreerOfLeesStatus:vi.fn(async()=>({ok:true as const,status:'in_beoordeling' as const,toegang:false})),beoordeel:vi.fn(async()=>({ok:false as const,reden:'versieconflict' as const}))};
  const allowRequest=vi.fn(async()=>true);
  return {workflow,allowRequest,handlers:maakAccountHttpHandlers({workflow,allowRequest,portalOrigin:portal,crmOrigin:crm})};
}
function req(origin=portal,body?:unknown,auth='Bearer test.token'){
  return new Request(origin+'/api/account',{method:'POST',headers:{Origin:origin,Authorization:auth,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
}
describe('portal HTTP boundary',()=>{
  it('returns only external status, not cached',async()=>{
    const {handlers}=setup();const res=await handlers.status(req());
    expect(res.status).toBe(200);expect(await res.json()).toEqual({ok:true,status:'in_beoordeling',toegang:false});
    expect(res.headers.get('Cache-Control')).toContain('no-store');
  });
  it('rejects wrong origin, missing token and throttled requests before workflow',async()=>{
    const {handlers,workflow,allowRequest}=setup();
    expect((await handlers.status(req(crm))).status).toBe(403);
    expect((await handlers.status(req(portal,undefined,''))).status).toBe(401);
    allowRequest.mockResolvedValue(false);
    expect((await handlers.status(req())).status).toBe(429);
    expect(workflow.registreerOfLeesStatus).not.toHaveBeenCalled();
  });
  it('rejects fabricated role and oversized payload',async()=>{
    const {handlers,workflow}=setup();
    expect((await handlers.review(req(crm,{accountId,expectedRevision:0,actie:{type:'afwijzen'},actorRole:'admin'}))).status).toBe(400);
    expect((await handlers.review(req(crm,{accountId,expectedRevision:0,actie:{type:'afwijzen'},extra:'x'.repeat(5000)}))).status).toBe(400);
    expect(workflow.beoordeel).not.toHaveBeenCalled();
  });
  it('passes validated revision and action, returns conflict',async()=>{
    const {handlers,workflow}=setup();const data={accountId,expectedRevision:3,actie:{type:'opschorten'}};
    expect((await handlers.review(req(crm,data))).status).toBe(409);
    expect(workflow.beoordeel).toHaveBeenCalledWith('test.token',data);
  });
  it('fails closed on missing infrastructure',async()=>{
    const {handlers,allowRequest,workflow}=setup();allowRequest.mockRejectedValue(new Error('private infrastructure error'));
    const res=await handlers.status(req());expect(res.status).toBe(503);expect(await res.json()).toEqual({ok:false,reden:'niet_beschikbaar'});
    expect(workflow.registreerOfLeesStatus).not.toHaveBeenCalled();
  });
});
