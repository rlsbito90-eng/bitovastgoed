// V84.3B: shared wire projection candidate. Pure read-only; NOT an HTTP handler.
// Only an authorized snapshot provider may issue this projection.
import type { berekenObjectKandidaatReadModel, ObjectCandidateReadInput } from './objectCandidateReadModel';
import {projectR2WeightedReview} from './matchingR2WeightedReview';
export const MATCH_ENGINE = 'r2-object-read-v1';
export const PAGE_SIZE = 25;
const uuid = (s:unknown):s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
type Row = ReturnType<typeof berekenObjectKandidaatReadModel>[number];
export type MatchingPageQuery = {object_id:string; page:number; snapshot_id:string|null};
export type MatchingSnapshot = {
  // Issued by a trusted server; the same immutable authorized snapshot is
  // required for all later pages. Never use a client-supplied complete flag.
  id:string; objectId:string; complete:boolean;
  rows:readonly Row[]; names:ReadonlyMap<string,string>;
  decisions:ObjectCandidateReadInput['besluiten']; weightedReview?:true;
};
function label(value:string,maximum:number):string {
  const clean=value.trim();
  if(!clean||clean.length>maximum||clean.includes('\0'))throw Error('invalid presentation value');
  return clean;
}
function texts(values:readonly string[]):string[] {
  if(values.length>100)throw Error('presentation limit');
  return values.map(x=>label(x,4000));
}
export function projectMobileMatching(snapshot:MatchingSnapshot,query:MatchingPageQuery) {
  if(!snapshot.complete||!uuid(snapshot.id)||!uuid(query.object_id)||snapshot.objectId!==query.object_id||
      !Number.isSafeInteger(query.page)||query.page<1||query.page>2000||
      (query.snapshot_id!==null&&query.snapshot_id!==snapshot.id)||
      (query.page!==1&&query.snapshot_id===null))throw Error('incomplete or stale snapshot');
  const total=snapshot.rows.length;
  if(total>50000||new Set(snapshot.rows.map(x=>x.relatieId.toLowerCase())).size!==total)throw Error('incomplete or duplicate snapshot');
  const offset=(query.page-1)*PAGE_SIZE;
  if(offset>=total&&query.page!==1)throw Error('page out of range');
  const rows=snapshot.rows.slice(offset,offset+PAGE_SIZE).map((p,i)=>{
    const route=p.besteRoute;
    if(!uuid(p.relatieId)||(route.zoekprofielId!==null&&!uuid(route.zoekprofielId))||
       !['relatie_basis','zoekprofiel'].includes(route.bron)||
       (route.bron==='relatie_basis')!==(route.zoekprofielId===null)||
       snapshot.decisions[p.relatieId]?.status==='afgewezen'||
       p.kanAutomatischVersturen!==false||p.kanAutomatischBodMaken!==false)throw Error('invalid candidate');
    return {rank:offset+i+1,relation_id:p.relatieId,profile_id:route.zoekprofielId,
      company:label(snapshot.names.get(p.relatieId)??'',250),
      profile:label(route.naam,250),priority:p.prioriteit,qualification:route.kwalificatie,
      shortlisted:snapshot.decisions[p.relatieId]?.status==='interessant',
      evidence:texts(route.toelichting.matcht),review:texts(route.toelichting.controleer),
      differences:texts(route.toelichting.afwijkend),yield_status:p.rendement.status,
      yield_explanation:label(p.rendement.uitleg,16000),...(p.correction?{score_correction:p.correction}:{}),...(snapshot.weightedReview?{weighted_review:p.weighted??projectR2WeightedReview(p.kwaliteit,route)}:{})};
  });
  const result = {engine:MATCH_ENGINE,snapshot_id:snapshot.id,object_id:query.object_id,page:query.page,total,
    complete:true,more:offset+rows.length<total,rows};
  if(new TextEncoder().encode(JSON.stringify(result)).byteLength>1048576)throw Error('response too large');
  return result;
}
