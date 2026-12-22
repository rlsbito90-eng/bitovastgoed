import {beforeEach,describe,expect,it,vi} from 'vitest';
import {objectMoveSnapshot,objectMoveOptions,saveObjectBoardMove,verifyMoveEvidence,type ObjectMoveSnapshot,type MoveOption} from './objectBoardMove';
const f=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn(),rows:{} as Record<string,any[]>}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:f.from,rpc:f.rpc}}));
const stage=(id:string,slug:string,sortOrder:number)=>({id,pipelineId:'p',slug,name:slug,sortOrder,isActive:true,isWon:false,isLost:false});
const stages=[stage('a','lead',10),stage('b','in_verkoop',40),stage('i','biedingen_ontvangen',80),stage('t','preferred_bidder',95)];
const snap:ObjectMoveSnapshot={id:'o',pipelineId:'p',stageId:'a',version:'2026-12-22T05:00:00.123456Z',lane:'intake'};
const opt:MoveOption={id:'b',slug:'in_verkoop',label:'In verkoop',lane:'matching'};
const o={id:'o',status:'beschikbaar',pipelineId:'p',pipelineStageId:'a',updatedAt:snap.version} as any;
const empty={candidates:[],bids:[],visits:[],deals:[],linkedDeals:0,children:0};
beforeEach(()=>{
 f.rpc.mockReset().mockResolvedValue({data:{outcome:'confirmed',id:'o',updated_at:'2026-12-22T05:01:00Z'},error:null});
 f.rows={object_pipeline:[],biedingen:[],deals:[],deal_objecten:[],objecten:[],pipeline_stages:stages.map(s=>({id:s.id,slug:s.slug,pipeline_id:s.pipelineId,is_active:true,is_won:false,is_lost:false,sort_order:s.sortOrder}))};
 f.from.mockImplementation(table=>{const builder:any={select:()=>builder,eq:()=>builder,is:()=>builder,in:()=>builder,neq:()=>builder,then:(resolve:any)=>resolve({data:f.rows[table],error:null,count:f.rows[table]?.length??null})};return builder;});
});
describe('Existing deployable object-stage command',()=>{
 it('excludes incomplete, archived, accepted and transaction states',()=>{
   const source={complete:true,offers:[]};
   expect(objectMoveSnapshot(o,stages,source)).toEqual(snap);
   expect(objectMoveSnapshot({...o,isArchived:true},stages,source)).toBeNull();
   expect(objectMoveSnapshot({...o,pipelineStageId:'t'},stages,source)).toBeNull();
   expect(objectMoveSnapshot(o,stages,{complete:false,offers:[]})).toBeNull();
   expect(objectMoveSnapshot(o,stages,{complete:true,offers:[{objectId:'o',status:'geaccepteerd'} as any]})).toBeNull();
   expect(objectMoveOptions(snap,stages,'intent_dd',source)).toEqual([]);
   expect(objectMoveOptions(snap,stages,'matching',source)).toEqual([{id:'b',slug:'in_verkoop',label:'in_verkoop',lane:'matching'}]);
 });
 it('requires actual milestone evidence and does not infer a bid from a drop',()=>{
   expect(()=>verifyMoveEvidence(snap,{id:'f',slug:'onderhandeling',label:'Onderhandeling',lane:'bidding'},empty)).toThrow('biedingsbewijs');
   expect(()=>verifyMoveEvidence(snap,{id:'v',slug:'bezichtigingen',label:'Bezichtigingen',lane:'indication_viewing'},empty)).toThrow('bezichtiging');
   expect(()=>verifyMoveEvidence(snap,{id:'n',slug:'nda_dataroom',label:'NDA',lane:'information'},empty)).toThrow('NDA');
   expect(()=>verifyMoveEvidence(snap,opt,{...empty,bids:[{status:'geaccepteerd'} as any]})).toThrow('transactiedossier');
 });
 it('uses the existing production RPC with exact version, phase and pipeline, not direct updates',async()=>{
   await saveObjectBoardMove(snap,opt);
   expect(f.rpc).toHaveBeenCalledExactlyOnceWith('bito_mobile_object_trajectory_v1',{p_id:'o',p_expected_updated_at:snap.version,p_pipeline_id:'p',p_from:'a',p_to:'b',p_unlock:false});
 });
 it('rejects stale confirmation and stops before RPC on accepted or missing evidence',async()=>{
   f.rpc.mockResolvedValueOnce({data:{outcome:'stale'},error:null});
   await expect(saveObjectBoardMove(snap,opt)).rejects.toThrow('tussentijds');
   f.rpc.mockClear();
   f.rows.biedingen=[{status:'geaccepteerd'}];
   await expect(saveObjectBoardMove(snap,opt)).rejects.toThrow('transactiedossier');
   expect(f.rpc).not.toHaveBeenCalled();
 });
});