import { effectieveCommercielePrioriteit, vergelijkCommercielePrioriteit } from '@/lib/commercielePrioriteit';
import { getAllMatchesFromData, VOLGENDE_ACTIE_LABELS, type Taak, type ObjectVastgoed, type Deal, type PipelineKandidaat, type Zoekprofiel } from '@/data/mock-data';
import { groupTodayWork, planningForTask } from '@/lib/tasks/workView';
import type {TaskPlanningMeta} from '@/lib/tasks/planning';
import { bepaalAandacht, type AandachtInvoer } from './aandacht';
import { bepaalLopendeTransacties } from './lopendeTransacties';
import { verdeelAandacht, type AandachtReview } from './aandachtReview';
import { komendeBodGeldigheid } from './cockpit';
import { buildCockpitMetrics } from './cockpitMetrics';
import { projectCockpitCommercial } from './cockpitCommercial';
import { planningCoversTasks, type DashboardSourceStatus, aggregateStatus } from './sourceHealth';
import type {UnifiedFeeRecord} from '@/lib/lifecycle/feeReporting';

export type CockpitSource={
 objecten:ObjectVastgoed[];
 deals:Deal[];
 taken:Taak[];
 kandidaten:PipelineKandidaat[];
 zoekprofielen:Zoekprofiel[];
 biedingen:AandachtInvoer['biedingen'];
 contactMoments:AandachtInvoer['contactMoments'] & NonNullable<Parameters<typeof bepaalLopendeTransacties>[0]['contactMoments']>;
 planning:Map<string,TaskPlanningMeta>;
 relatieNaam:(id:string)=>string|null;
};

export function selectCockpitWork(source:Pick<CockpitSource,'objecten'|'deals'|'taken'|'kandidaten'|'planning'>,now:Date){
 const objectById=new Map(source.objecten.map(o=>[o.id,o]));
 const dealById=new Map(source.deals.map(d=>[d.id,d]));
 const prioriteit=(task:Taak)=>{
  const deal=task.dealId?dealById.get(task.dealId):undefined;
  const objectId=task.objectId??deal?.objectId;
  const relatieId=task.relatieId??deal?.relatieId;
  const kandidaat=objectId&&relatieId?source.kandidaten.find(k=>k.objectId===objectId&&k.relatieId===relatieId&&k.pipelineFase!=='afgevallen'&&k.pipelineFase!=='afgerond'):undefined;
  return effectieveCommercielePrioriteit(kandidaat?.commercielePrioriteit,objectId?objectById.get(objectId)?.commercielePrioriteit:undefined);
 };
 return groupTodayWork(source.taken,t=>planningForTask(t,source.planning),now,(a,b)=>vergelijkCommercielePrioriteit(prioriteit(a),prioriteit(b)));
}

export function selectCockpitAttention(source:CockpitSource,now:Date,reviewReady:boolean){
 return bepaalAandacht({
  objecten:source.objecten,kandidaten:source.kandidaten,biedingen:source.biedingen,
  contactMoments:source.contactMoments,taken:source.taken,deals:source.deals,
  matches:getAllMatchesFromData(source.zoekprofielen,source.objecten,source.kandidaten),
  aantalZoekprofielen:source.zoekprofielen.filter(z=>z.status==='actief').length,
  toonGepland:reviewReady,planDatumVoor:t=>source.planning.get(t.id)?.planDatum??null,
  relatieNaam:source.relatieNaam,
 },now);
}
export function selectCockpitTransactions(source:CockpitSource,now:Date){
 return bepaalLopendeTransacties({
  objecten:source.objecten,kandidaten:source.kandidaten,biedingen:source.biedingen,
  contactMoments:source.contactMoments,taken:source.taken,
  planDatumVoor:t=>source.planning.get(t.id)?.planDatum??null,
  relatieNaam:source.relatieNaam,
  actieLabel:type=>VOLGENDE_ACTIE_LABELS[type as keyof typeof VOLGENDE_ACTIE_LABELS]??null,
 },now,Number.POSITIVE_INFINITY);
}

export type CockpitCoverage=Record<'objecten'|'taken'|'deals'|'kandidaten'|'contactmomenten'|'zoekprofielen'|'biedingen'|'planning'|'fees'|'reviews',DashboardSourceStatus>;

/** Server-callable pure core. Its caller MUST establish account/workspace/session
 * binding, authorization, a complete source snapshot and review ownership.
 * Coverage is trusted server evidence, never a request parameter. No DB/auth
 * import and no mutation. Run server in Europe/Amsterdam. */
export function buildCanonicalCockpitSnapshot(source:CockpitSource,coverage:CockpitCoverage,fees:UnifiedFeeRecord[],reviews:AandachtReview[],now:Date,taskScope:'own'|'visible'){
 if(!Number.isFinite(now.getTime()))throw Error('Ongeldige peildatum');
 if(Intl.DateTimeFormat().resolvedOptions().timeZone!=='Europe/Amsterdam')throw Error('Server vereist Nederlandse tijdzone');
 const ok=(...keys:(keyof CockpitCoverage)[])=>aggregateStatus(...keys.map(k=>coverage[k]))==='klaar';
 const workReady=ok('objecten','taken','deals','kandidaten','planning')&&planningCoversTasks(source.taken,[...source.planning.values()]);
 const attentionReady=workReady&&ok('contactmomenten','zoekprofielen','biedingen');
 const transactionReady=workReady&&ok('contactmomenten','biedingen');
 const reviewReady=attentionReady&&ok('reviews');
 const work=workReady?selectCockpitWork(source,now):null;
 const attention=attentionReady?verdeelAandacht(selectCockpitAttention(source,now,reviewReady),reviewReady?reviews:[],now):null;
 const transactions=transactionReady?selectCockpitTransactions(source,now):null;
 const validity=ok('objecten','biedingen')?komendeBodGeldigheid(source.biedingen,source.objecten,now):null;
 const feeRows=ok('fees')?fees:null;
 const year=now.getFullYear();
 const metrics=buildCockpitMetrics({objects:ok('objecten')?source.objecten.filter(o=>!o.isArchived):null,fees:feeRows,year,overdueTasks:work?.achterstallig.length??null,taskScope,
  attention:attention?{required:attention.items.length,managed:reviewReady?attention.beheerst:null}:null});
 const commercial=projectCockpitCommercial({work,attention:attention?{items:attention.items,beheerst:reviewReady?attention.beheerst:null}:null,transactions,validity,fees:feeRows,year,
  context:t=>{const deal=source.deals.find(d=>d.id===t.dealId),o=source.objecten.find(x=>x.id===(t.objectId??deal?.objectId));return [o?.titel,t.relatieId?source.relatieNaam(t.relatieId):null].filter(Boolean).join(' · ')||null;},
  planDate:t=>source.planning.get(t.id)?.planDatum??null,party:source.relatieNaam});
 return {metrics,commercial};
}
