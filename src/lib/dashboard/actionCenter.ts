import type { Taak, PipelineKandidaat } from '@/data/mock-data';
import type { Bieding } from '@/lib/biedingen/types';
import { BIEDING_STATUS_LABELS } from '@/lib/biedingen/types';
import { OPEN_BIEDING_STATUSSEN } from '@/lib/biedingen/status';
import { isVerlopen, fmtBidDeadline, fmtEur, bidDeadlineInstant } from '@/lib/biedingen/format';
import { isActiveSourceTask, matchesTaskSourceIdentity, pipelineNextActionIdentity, type TaskSourceIdentity } from '@/lib/tasks/sourceIdentity';
import type { TaskPlanningMeta } from '@/lib/tasks/planning';
import type { AandachtObject, AandachtOverzicht } from './aandacht';

export type ActionState = 'required' | 'planned' | 'waiting' | 'parked';
export interface ActionRow {
  id: string; objectId: string; title: string; label: string; detail: string;
  state: ActionState; hard: boolean; taskId: string | null; inWorklist: boolean; verifyLink: boolean;
}
interface Input {
  objects: AandachtObject[]; candidates: PipelineKandidaat[]; bids: Bieding[];
  tasks: Taak[]; planning: Map<string, TaskPlanningMeta>; workIds: Set<string>;
  legacy: AandachtOverzicht; now: Date; party: (id: string) => string | null;
}
const active = new Set(['te_beoordelen','beschikbaar','onder_optie','on_hold']);
const closed = new Set(['afgerond','afgevallen']);
const today = (now:Date) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
function hardExpired(task: Taak, now: Date): boolean {
  if (!task.deadline) return false;
  if (!task.deadlineTijd) return task.deadline < today(now);
  const instant=bidDeadlineInstant(task.deadline,task.deadlineTijd.slice(0,8));
  return instant!==null && instant<=now.getTime();
}
export function projectActionCenter(input: Input): ActionRow[] {
  const {objects,candidates,bids,tasks,planning,workIds,legacy,now,party}=input;
  const rows: ActionRow[]=[];
  const objectMap=new Map(objects.filter(o=>!o.isArchived&&!o.softDeletedAt&&active.has(o.status)).map(o=>[o.id,o]));
  const linked=new Set<string>();
  const add=(o:AandachtObject,id:string,label:string,detail:string,identity:TaskSourceIdentity|null,hard:boolean,defaultState:ActionState)=>{
    const matches=identity?tasks.filter(t=>isActiveSourceTask(t)&&matchesTaskSourceIdentity(t,identity)):[];
    const task=matches.length===1&&matches[0].objectId===o.id?matches[0]:undefined;
    const verifyLink=matches.length>0&&!task;
    if(task)linked.add(task.id);
    const plan=task?planning.get(task.id):undefined;
    const urgent=hard||Boolean(task&&hardExpired(task,now));
    let state:ActionState=defaultState;
    if(urgent||verifyLink)state='required';
    else if(o.status==='on_hold')state='parked';
    else if(task?.status==='wacht_op_reactie')state='waiting';
    else if(plan?.planningBucket==='later')state='parked';
    else if(task&&workIds.has(task.id))state='required';
    else if(plan?.planDatum&&plan.planDatum>today(now))state='planned';
    rows.push({id,objectId:o.id,title:o.titel,label,detail,state,hard:urgent,taskId:task?.id??null,inWorklist:!!task&&workIds.has(task.id),verifyLink});
  };
  for(const bid of bids){
    const o=objectMap.get(bid.objectId);
    if(!o||!OPEN_BIEDING_STATUSSEN.includes(bid.status))continue;
    const expired=isVerlopen(bid,now);
    const detail=[fmtEur(bid.bedrag),party(bid.relatieId),BIEDING_STATUS_LABELS[bid.status],bid.geldigTot?fmtBidDeadline(bid):null].filter(Boolean).join(' · ');
    // Validity is its own source slot, not the commercial response task.
    if(bid.geldigTot){
      add(o,'validity:'+bid.id,expired?'Geldigheid bod verstreken':'Geldigheid bod bewaken',detail,
        {sourceKind:'bieding',sourceId:bid.id,sourceSlot:'geldigheid'},expired,'planned');
    }
    // An open commercial position is not automatically covered by a validity reminder.
    add(o,'bid:'+bid.id,'Open bieding opvolgen',detail,null,false,'required');
  }
  for(const c of candidates){
    const o=objectMap.get(c.objectId);
    if(!o||closed.has(c.pipelineFase)||(!c.volgendeActieDatum&&!c.volgendeActieOmschrijving?.trim()))continue;
    const identity=pipelineNextActionIdentity(c.id);
    const detail=[party(c.relatieId),c.volgendeActieOmschrijving,c.volgendeActieDatum].filter(Boolean).join(' · ');
    add(o,'candidate:'+c.id,'Kandidaatopvolging',detail,identity,false,
      c.volgendeActieDatum&&c.volgendeActieDatum>today(now)?'planned':'required');
  }
  for(const task of tasks){
    const o=task.objectId?objectMap.get(task.objectId):undefined;
    if(!o||linked.has(task.id)||!isActiveSourceTask(task))continue;
    const plan=planning.get(task.id);
    const hard=hardExpired(task,now);
    // Daily work is already actionable in Mijn werkzaamheden; do not make a second CTA.
    if(workIds.has(task.id)) continue;
    if(!hard&&task.status!=='wacht_op_reactie'&&plan?.planningBucket!=='later'&&!(plan?.planDatum&&plan.planDatum>today(now)))continue;
    const state:ActionState=hard?'required':task.status==='wacht_op_reactie'?'waiting':plan?.planningBucket==='later'?'parked':'planned';
    rows.push({id:'task:'+task.id,objectId:o.id,title:o.titel,label:task.titel,detail:task.deadline??plan?.planDatum??'',state,hard,taskId:task.id,inWorklist:false,verifyLink:false});
  }
  // Existing generic object health remains available; never infer identity from its text.
  for(const item of [...legacy.items,...legacy.onHold]){
    const generic=item.signaal==='geen_activiteit'||item.signaal==='geen_kandidaat'||item.signaal==='on_hold';
    const extra=item.overigeSignalen.filter(s=>!s.includes('bieding')&&!s.includes('Opvolging kandidaat'));
    if(!generic&&!extra.length)continue;
    const o=objectMap.get(item.objectId); if(!o)continue;
    rows.push({id:'object:'+item.objectId,objectId:o.id,title:o.titel,label:generic?item.label:extra.join(' · '),
      detail:generic?item.toelichting:'Bekijk de aanvullende dossiersignalen.',state:o.status==='on_hold'?'parked':'required',hard:false,taskId:null,inWorklist:false,verifyLink:false});
  }
  return rows.sort((a,b)=>Number(b.hard)-Number(a.hard)||a.title.localeCompare(b.title,'nl')||a.id.localeCompare(b.id));
}
