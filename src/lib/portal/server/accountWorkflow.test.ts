import { describe, expect, it, vi } from 'vitest';
import { maakAccountWorkflow, type AccountWorkflowDeps, type OpgeslagenAccount } from './accountWorkflow';
const config = { enabled:true, portalIssuer:'https://portal.example.invalid/auth/v1', crmIssuer:'https://crm.example.invalid/auth/v1' };
const identity = { issuer:config.portalIssuer, subject:'external-a', emailVerified:true };
const account: OpgeslagenAccount = { id:'a', ...identity, status:'in_beoordeling', revision:0, relatieId:null, contactpersoonId:null };
function setup() {
  const deps = {
    leesConfig:vi.fn(async()=>config),
    verifieerPortalToken:vi.fn(async()=>identity),
    verifieerCrmAdmin:vi.fn(async()=>({id:'admin-a',rollen:['admin']})),
    zoekAccount:vi.fn(async():Promise<OpgeslagenAccount|null>=>null),
    maakAanvraagEenmalig:vi.fn(async()=>account),
    leesAccount:vi.fn(async()=>account),
    controleerEmail:vi.fn(async()=>true),
    leesContact:vi.fn(async()=>({id:'c',relatieId:'r',actief:true})),
    bewaarBeoordelingAtomair:vi.fn(async()=>true),
  } satisfies AccountWorkflowDeps;
  return {deps, workflow:maakAccountWorkflow(deps)};
}
const request = {accountId:'a',expectedRevision:0,actie:{type:'goedkeuren' as const,relatieId:'r',contactpersoonId:'c'}};
describe('portal account server workflow',()=>{
  it('creates pending account only from verified external identity',async()=>{
    const {deps,workflow}=setup();
    expect(await workflow.registreerOfLeesStatus('external')).toEqual({ok:true,status:'in_beoordeling',toegang:false});
    expect(deps.maakAanvraagEenmalig).toHaveBeenCalledWith(identity);
  });
  it('does not recreate or reset revoked account',async()=>{
    const {deps,workflow}=setup();
    deps.zoekAccount.mockResolvedValue({...account,status:'ingetrokken'});
    expect(await workflow.registreerOfLeesStatus('external')).toEqual({ok:true,status:'ingetrokken',toegang:false});
    expect(deps.maakAanvraagEenmalig).not.toHaveBeenCalled();
  });
  it('rejects wrong issuer and disabled portal without creating accounts',async()=>{
    const {deps,workflow}=setup();
    deps.verifieerPortalToken.mockResolvedValue({...identity,issuer:config.crmIssuer});
    expect(await workflow.registreerOfLeesStatus('crm')).toEqual({ok:false,reden:'geen_toegang'});
    deps.leesConfig.mockResolvedValue({...config,enabled:false});
    expect(await workflow.registreerOfLeesStatus('external')).toEqual({ok:false,reden:'niet_beschikbaar'});
    expect(deps.maakAanvraagEenmalig).not.toHaveBeenCalled();
  });
  it('checks current contact before returning access',async()=>{
    const {deps,workflow}=setup();
    deps.zoekAccount.mockResolvedValue({...account,status:'goedgekeurd',relatieId:'r',contactpersoonId:'c'});
    expect(await workflow.registreerOfLeesStatus('external')).toEqual({ok:true,status:'goedgekeurd',toegang:true});
    deps.leesContact.mockResolvedValue({id:'c',relatieId:'other',actief:true});
    expect(await workflow.registreerOfLeesStatus('external')).toEqual({ok:true,status:'goedgekeurd',toegang:false});
  });
  it('does not even read account when admin authorization fails',async()=>{
    const {deps,workflow}=setup();
    deps.verifieerCrmAdmin.mockResolvedValue({id:'staff',rollen:['medewerker']});
    expect(await workflow.beoordeel('staff',request)).toEqual({ok:false,reden:'geen_bevoegdheid'});
    expect(deps.leesAccount).not.toHaveBeenCalled();
  });
  it('loads verified facts and writes review plus audit via atomic port',async()=>{
    const {deps,workflow}=setup();
    const result=await workflow.beoordeel('admin',request);
    expect(result.ok).toBe(true);
    expect(deps.controleerEmail).toHaveBeenCalledWith(identity.issuer,identity.subject);
    expect(deps.bewaarBeoordelingAtomair).toHaveBeenCalledTimes(1);
    expect(result.ok && Object.keys(result.account).sort()).toEqual(['contactpersoonId','id','relatieId','revision','status']);
  });
  it('reports concurrent update as conflict',async()=>{
    const {deps,workflow}=setup();
    deps.bewaarBeoordelingAtomair.mockResolvedValue(false);
    expect(await workflow.beoordeel('admin',request)).toEqual({ok:false,reden:'versieconflict'});
  });
  it('does not write when provider email verification is missing',async()=>{
    const {deps,workflow}=setup();
    deps.controleerEmail.mockResolvedValue(false);
    expect(await workflow.beoordeel('admin',request)).toEqual({ok:false,reden:'email_niet_geverifieerd'});
    expect(deps.bewaarBeoordelingAtomair).not.toHaveBeenCalled();
  });
});
