import {beforeEach,describe,expect,it,vi} from 'vitest';
import {objectMoveSnapshot,objectMoveOptions,saveObjectBoardMove,planObjectPhase,type ObjectMoveSnapshot} from './objectBoardMove';
import {OBJECT_LANES,type ObjectLane} from './commercialPipelineV2';
const f=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:f.rpc}}));
const stage={id:'a',pipelineId:'p',slug:'lead',name:'Lead',sortOrder:10,isActive:true,isWon:false,isLost:false};
const snap:ObjectMoveSnapshot={id:'o',version:'2026-12-22T05:00:00.123456Z',manualLane:null,lane:'intake'};
const o={id:'o',status:'beschikbaar',pipelineId:'p',pipelineStageId:'a',updatedAt:snap.version} as any;
const source={complete:true,offers:[]};
beforeEach(()=>{f.rpc.mockReset().mockImplementation((_fn,args)=>Promise.resolve({data:{outcome:'confirmed',id:'o',lane:args.p_target_lane,updated_at:'2026-12-22T05:01:00Z',task_id:'t'},error:null}));});
describe('Direct commercial phase command',()=>{
 it('permits all 56 directed changes without milestone evidence',async()=>{
   for(const from of OBJECT_LANES)for(const to of OBJECT_LANES){
     const current=objectMoveSnapshot({...o,commercialPipelineLane:from.id},[stage],{complete:false,offers:[]})!;
     expect(current.lane).toBe(from.id);
     expect(objectMoveOptions(current).some(l=>l.id===to.id)).toBe(from.id!==to.id);
     if(from.id!==to.id){const result=await saveObjectBoardMove(current,to.id);expect(result.lane).toBe(to.id);}
   }
   expect(f.rpc).toHaveBeenCalledTimes(56);
 });
 it('keeps real transaction objects eligible; archive, hold, terminal and stale snapshots are protected',()=>{
   expect(objectMoveSnapshot(o,[stage],source)).toEqual(snap);
   expect(objectMoveSnapshot({...o,pipelineStageId:'a'},[{...stage,slug:'closing'}],source)?.lane).toBe('notary');
   for(const patch of [{isArchived:true},{status:'on_hold'},{softDeletedAt:'2026-01-01'},{updatedAt:undefined}])expect(objectMoveSnapshot({...o,...patch},[stage],source)).toBeNull();
   expect(objectMoveSnapshot(o,[{...stage,isWon:true}],source)).toBeNull();
 });
 it('uses the exact server version and commercial phase only',async()=>{
   await saveObjectBoardMove(snap,'notary');
   expect(f.rpc).toHaveBeenCalledExactlyOnceWith('bito_web_commercial_phase_move_v1',{p_id:'o',p_expected_updated_at:snap.version,p_expected_lane:null,p_target_lane:'notary'});
 });
 it('rejects invalid same-phase and stale outcomes',async()=>{
   await expect(saveObjectBoardMove(snap,'bogus' as ObjectLane)).rejects.toThrow('Ongeldige');
   await expect(saveObjectBoardMove(snap,'intake')).rejects.toThrow('Ongeldige');
   expect(f.rpc).not.toHaveBeenCalled();
   f.rpc.mockResolvedValueOnce({data:{outcome:'stale'},error:null});
   await expect(saveObjectBoardMove(snap,'matching')).rejects.toThrow('tussentijds');
 });
 it('schedules optional phase-owned tasks only after phase is selected',async()=>{
   await expect(planObjectPhase(snap,'prepare','2027-01-01','09:00')).rejects.toThrow();
   expect(f.rpc).not.toHaveBeenCalled();
   await expect(planObjectPhase({...snap,lane:'indication_viewing',manualLane:'indication_viewing'},'viewing','2027-01-01','09:00')).resolves.toBe('t');
   expect(f.rpc).toHaveBeenCalledExactlyOnceWith('bito_web_commercial_phase_plan_v1',{p_id:'o',p_expected_updated_at:snap.version,p_lane:'indication_viewing',p_action:'viewing',p_date:'2027-01-01',p_time:'09:00'});
 });
});
