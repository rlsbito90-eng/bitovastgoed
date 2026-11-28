import {describe,it,expect,vi} from 'vitest';
import {maakAanbodWorkflow,type ActuelePublicatie} from './aanbodWorkflow';
import type {PortalAccount} from '../publicatieToegang';
const account:PortalAccount={id:'a',relatieId:'r',status:'goedgekeurd',emailGeverifieerd:true};
const row:ActuelePublicatie={
 snapshot:{id:'public-1',objectId:'internal-1',revision:1,status:'gepubliceerd',niveau:'geselecteerd',
 inhoud:{titel:'Bedrijfsruimte',regio:'Brabant',vastgoedtype:'Bedrijfspand',samenvatting:'Test',vraagprijs:500000,jaarhuur:null,oppervlakte:null,verhuursituatie:null,strategie:null},
 teaser:null,relatieMachtigingen:['r'],accountMachtigingen:[],verkoperToestemmingVersie:'v1',gepubliceerdDoor:'admin',gepubliceerdOp:'2026-11-29T12:00:00Z'},
 status:'gepubliceerd',actueleToestemmingVersie:'v1',objectBeschikbaar:true,relatieMachtigingen:['r'],accountMachtigingen:[],
};
function setup(){
 const deps={verifieerAccount:vi.fn(async():Promise<PortalAccount|null>=>account),leesPagina:vi.fn(async()=>({rows:[row],nextCursor:null as string|null})),leesDetail:vi.fn(async():Promise<ActuelePublicatie|null>=>row)};
 return {deps,workflow:maakAanbodWorkflow(deps)};
}
describe('actuele aanbodautorisatie',()=>{
 it('returns only approved external projection',async()=>{
  const {workflow}=setup();const r=await workflow.lijst('token',{cursor:null,limit:20});
  expect(r).toEqual({ok:true,items:[{id:'public-1',revision:1,...row.snapshot.inhoud}],nextCursor:null});
 });
 it('blocks inactive accounts before reading offers',async()=>{
  const {deps,workflow}=setup();deps.verifieerAccount.mockResolvedValue({...account,status:'opgeschort'});
  expect(await workflow.lijst('token',{cursor:null,limit:20})).toEqual({ok:false,reden:'geen_toegang'});
  expect(deps.leesPagina).not.toHaveBeenCalled();
 });
 it('rechecks current permission, consent, status and availability',async()=>{
  const {deps,workflow}=setup();
  for(const change of [{relatieMachtigingen:['other']},{actueleToestemmingVersie:'v2'},{status:'gepauzeerd' as const},{objectBeschikbaar:false}]){
   deps.leesDetail.mockResolvedValue({...row,...change});
   expect(await workflow.detail('token','public-1')).toEqual({ok:false,reden:'niet_gevonden'});
  }
 });
 it('returns indistinguishable not-found for other and missing objects',async()=>{
  const {deps,workflow}=setup();expect(await workflow.detail('token','other')).toEqual({ok:false,reden:'niet_gevonden'});
  deps.leesDetail.mockResolvedValue(null);expect(await workflow.detail('token','public-1')).toEqual({ok:false,reden:'niet_gevonden'});
 });
 it('caps page size before any database work',async()=>{
  const {deps,workflow}=setup();expect(await workflow.lijst('token',{cursor:null,limit:51})).toEqual({ok:false,reden:'ongeldige_aanvraag'});
  expect(deps.leesPagina).not.toHaveBeenCalled();
 });
});
