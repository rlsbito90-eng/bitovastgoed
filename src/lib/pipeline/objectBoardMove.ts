import type {ObjectVastgoed, PipelineStage} from '@/data/mock-data';
import {projectObject, scopeForLane, type EvidenceSource} from './commercialPipelineV2';
import {supabase} from '@/integrations/supabase/client';

const laneSlugs:Readonly<Record<string,readonly string[]>>=Object.freeze({
  intake:['lead','gekwalificeerd','in_voorbereiding'],
  matching:['in_verkoop','kandidaten_benaderd'],
  information:['nda_dataroom'],
  indication_viewing:['bezichtigingen','biedingen_ontvangen'],
  bidding:['biedingen_ontvangen','onderhandeling'],
});
const ordinary=new Set(Object.values(laneSlugs).flat());
const activeStatus=new Set(['te_beoordelen','beschikbaar','onder_optie']);
const activeBid=new Set(['ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd']);
const advancedCandidate=new Set(['loi_ontvangen','due_diligence','koopovereenkomst_concept','koopovereenkomst_ter_ondertekening','koopovereenkomst_getekend','transport_closing','afgerond']);
const validStage=(s:PipelineStage)=>s.isActive===true&&!s.isWon&&!s.isLost;
export type ObjectMoveSnapshot={id:string;pipelineId:string;stageId:string;version:string;lane:string};
export type MoveOption={id:string;label:string;slug:string;lane:string};
export function objectMoveSnapshot(o:ObjectVastgoed|undefined,stages:readonly PipelineStage[],source:EvidenceSource,blocked=false):ObjectMoveSnapshot|null{
  if(!o||blocked||!source.complete||!o.updatedAt||!Number.isFinite(Date.parse(o.updatedAt))||!o.pipelineId||!o.pipelineStageId||
      !activeStatus.has(o.status)||o.isArchived||o.archivedAt||o.softDeletedAt||o.isPortefeuille||o.parentObjectId||
      source.offers.some(b=>b.objectId===o.id&&b.status==='geaccepteerd'))return null;
  const from=stages.find(s=>s.id===o.pipelineStageId&&s.pipelineId===o.pipelineId);
  if(!from||!validStage(from)||!ordinary.has(from.slug))return null;
  const projected=projectObject(o,from,source);
  if(!projected||scopeForLane(projected.lane)!=='active'||!Object.prototype.hasOwnProperty.call(laneSlugs,projected.lane))return null;
  return {id:o.id,pipelineId:o.pipelineId,stageId:from.id,version:o.updatedAt,lane:projected.lane};
}
export function objectMoveOptions(snapshot:ObjectMoveSnapshot,stages:readonly PipelineStage[],target:string,source:EvidenceSource):MoveOption[]{
  if(!source.complete||snapshot.lane===target||!Object.prototype.hasOwnProperty.call(laneSlugs,target))return [];
  const allowed=laneSlugs[target];
  return allowed.flatMap(slug=>{
    const candidates=stages.filter(s=>s.pipelineId===snapshot.pipelineId&&s.slug===slug&&validStage(s));
    if(candidates.length!==1||candidates[0].id===snapshot.stageId)return [];
    const stage=candidates[0];
    // The projected lane must be correct, particularly when an indicative offer
    // and a formal offer share the old technical phase.
    const projection=projectObject({id:snapshot.id,status:'beschikbaar',pipelineStageId:stage.id},stage,source);
    return projection?.lane===target?[{id:stage.id,label:stage.name,slug,lane:target}]:[];
  });
}
type CandidateRow={id:string;pipeline_fase:string;teaser_verstuurd:boolean;teaser_verstuurd_op:string|null;nda_verstuurd:boolean;nda_verstuurd_op:string|null;informatie_gedeeld:boolean;informatie_gedeeld_op:string|null};
type BidRow={id:string;object_id:string;relatie_id:string;object_pipeline_id:string|null;bod_karakter:string|null;offer_type:string;richting:string;status:string;counter_offer_to_id:string|null;bedrag:number|null};
type VisitRow={object_pipeline_id:string;status:string};
type DealRow={id:string;fase:string;is_archived:boolean};
type EvidenceRows={candidates:CandidateRow[];bids:BidRow[];visits:VisitRow[];deals:DealRow[];linkedDeals:number;children:number};
export function verifyMoveEvidence(snapshot:ObjectMoveSnapshot,option:MoveOption,e:EvidenceRows){
  const c=e.candidates.filter(x=>!['afgevallen','afgerond'].includes(x.pipeline_fase));
  if(e.bids.some(b=>b.status==='geaccepteerd')||e.candidates.some(k=>advancedCandidate.has(k.pipeline_fase))||
    e.deals.some(d=>d.fase==='closing'||d.fase==='afgerond')||e.linkedDeals>0||e.children>0)
    throw new Error('Gebruik het transactiedossier voor dit object.');
  const active=e.bids.filter(b=>activeBid.has(b.status)&&b.richting==='van_koper'&&Number(b.bedrag)>0);
  const source:EvidenceSource={complete:true,offers:active.map(b=>({id:b.id,objectId:b.object_id,relatieId:b.relatie_id,objectPipelineId:b.object_pipeline_id??undefined,
    bodKarakter:b.bod_karakter,offerType:b.offer_type,richting:b.richting,status:b.status,counterOfferToId:b.counter_offer_to_id??undefined})) as EvidenceSource['offers']};
  const allCompeting=e.bids.some(b=>activeBid.has(b.status)&&(b.richting==='van_verkoper'||b.richting==='namens_verkoper'||!!b.counter_offer_to_id));
  // Preserve actual evidence, never infer a contract or create a bid from a drop.
  if(option.slug==='kandidaten_benaderd'&&!c.some(k=>k.teaser_verstuurd&&k.teaser_verstuurd_op))throw new Error('Registreer eerst de benadering van een kandidaat.');
  if(option.slug==='nda_dataroom'&&!c.some(k=>(k.nda_verstuurd&&k.nda_verstuurd_op)||(k.informatie_gedeeld&&k.informatie_gedeeld_op)))throw new Error('Registreer eerst de NDA of gedeelde informatie.');
  if(option.slug==='bezichtigingen'&&!e.visits.some(v=>c.some(k=>k.id===v.object_pipeline_id)&&['gepland','in_uitvoering','afgerond'].includes(v.status)))throw new Error('Plan of registreer eerst een bezichtiging.');
  if(['biedingen_ontvangen','onderhandeling'].includes(option.slug)){
    if(e.bids.some(b=>activeBid.has(b.status)&&b.richting==='van_koper'&&!(Number(b.bedrag)>0)))throw new Error('Controleer eerst de bedragen van de biedingen.');
    const stage={id:option.id,slug:option.slug,isWon:false,isLost:false};
    const projection=projectObject({id:snapshot.id,status:'beschikbaar',pipelineStageId:option.id},stage,source);
    if(projection?.lane!==option.lane||(option.lane==='indication_viewing'&&allCompeting))throw new Error('Het geregistreerde biedingsbewijs past niet bij deze fase.');
  }
}
function complete<T>(r:{data:T[]|null;count:number|null;error:unknown}):T[]{
  if(r.error||!Array.isArray(r.data)||r.count!==r.data.length)throw new Error('Dossierbron niet volledig. Laad de pipeline opnieuw.');
  return r.data;
}
/** Uses only the deployed invoker RPC with authenticated user context and expected updated_at.
 * Reads fresh evidence before that call; it does not claim atomic evidence locks on every related
 * row. Transaction, accepted-offer and candidate updates remain on dedicated workflows.
 */
export async function saveObjectBoardMove(snapshot:ObjectMoveSnapshot,option:MoveOption):Promise<void>{
  if(!Object.prototype.hasOwnProperty.call(laneSlugs,option.lane)||!laneSlugs[option.lane].includes(option.slug)||snapshot.lane===option.lane||snapshot.stageId===option.id)throw new Error('Ongeldige fasewijziging.');
  const from=(table:string)=>(supabase as any).from(table);
  const [cand,bids,deals,links,children,stageRows]=await Promise.all([
    from('object_pipeline').select('id,pipeline_fase,teaser_verstuurd,teaser_verstuurd_op,nda_verstuurd,nda_verstuurd_op,informatie_gedeeld,informatie_gedeeld_op',{count:'exact'}).eq('object_id',snapshot.id).is('soft_deleted_at',null),
    from('biedingen').select('id,object_id,relatie_id,object_pipeline_id,bod_karakter,offer_type,richting,status,counter_offer_to_id,bedrag',{count:'exact'}).eq('object_id',snapshot.id),
    from('deals').select('id,fase,is_archived',{count:'exact'}).eq('object_id',snapshot.id).is('soft_deleted_at',null),
    from('deal_objecten').select('id,deal_id',{count:'exact'}).eq('object_id',snapshot.id),
    from('objecten').select('id',{count:'exact'}).eq('parent_object_id',snapshot.id).is('soft_deleted_at',null),
    from('pipeline_stages').select('id,pipeline_id,slug,is_active,is_won,is_lost,sort_order',{count:'exact'}).eq('pipeline_id',snapshot.pipelineId),
  ]);
  const candidates=complete<CandidateRow>(cand);
  const bidRows=complete<BidRow>(bids);
  const dealRows=complete<DealRow>(deals);
  const linkRows=complete<{id:string;deal_id:string}>(links);
  const childRows=complete<{id:string}>(children);
  const stages=complete<{id:string;pipeline_id:string;slug:string;is_active:boolean;is_won:boolean;is_lost:boolean;sort_order:number}>(stageRows);
  const target=stages.find(x=>x.id===option.id&&x.slug===option.slug&&x.is_active&&!x.is_won&&!x.is_lost);
  const original=stages.find(x=>x.id===snapshot.stageId&&x.is_active&&!x.is_won&&!x.is_lost&&ordinary.has(x.slug));
  const threshold=stages.filter(x=>x.slug==='preferred_bidder'&&x.is_active);
  if(!target||!original||threshold.length!==1||target.sort_order>=threshold[0].sort_order||original.sort_order>=threshold[0].sort_order)throw new Error('Fase-indeling gewijzigd. Laad de pipeline opnieuw.');
  const multiObject=dealRows.length?complete<{id:string}>(await from('deal_objecten').select('id',{count:'exact'}).in('deal_id',dealRows.map(d=>d.id)).neq('object_id',snapshot.id)).length:0;
  const liveCandidateIds=candidates.filter(k=>!['afgevallen','afgerond'].includes(k.pipeline_fase)).map(k=>k.id);
  let visits:VisitRow[]=[];
  if(option.slug==='bezichtigingen'&&liveCandidateIds.length){
    visits=complete<VisitRow>(await from('bezichtigingen').select('object_pipeline_id,status',{count:'exact'}).in('object_pipeline_id',liveCandidateIds));
  }
  verifyMoveEvidence(snapshot,option,{candidates,bids:bidRows,deals:dealRows,visits,linkedDeals:multiObject+linkRows.filter(l=>!dealRows.some(d=>d.id===l.deal_id)).length,children:childRows.length});
  const result=await (supabase as any).rpc('bito_mobile_object_trajectory_v1',{
    p_id:snapshot.id,p_expected_updated_at:snapshot.version,p_pipeline_id:snapshot.pipelineId,
    p_from:snapshot.stageId,p_to:option.id,p_unlock:false,
  });
  if(result.error)throw new Error('Fasewijziging niet bevestigd. Laad het dossier opnieuw.');
  if(result.data?.outcome==='stale')throw new Error('Dossier tussentijds gewijzigd. Laad opnieuw.');
  if(result.data?.outcome!=='confirmed'||result.data.id!==snapshot.id||!result.data.updated_at||Date.parse(result.data.updated_at)<Date.parse(snapshot.version))throw new Error('Fasewijziging niet bevestigd. Gebruik het dossier.');
}
