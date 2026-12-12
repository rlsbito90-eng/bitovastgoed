// V84.3C candidate: read-only orchestration, NOT a deployed HTTP route.
// Infrastructure must implement authorization and a complete RLS-scoped,
// consistent source snapshot. No service-role key, no client-provided CRM rows.
import {berekenObjectKandidaatReadModel,beoordeelHandmatigGeselecteerdeRelatie,type ObjectCandidateReadInput} from './objectCandidateReadModel';
import {projectMobileMatching,type MatchingSnapshot,type MatchingPageQuery} from './mobileMatchingProjection';
import type {MatchingSnapshotTicket} from './matchingSnapshotTicket';
import type {Rendementscriterium} from '@/hooks/useRelatieMatchingData';
import {maakKandidaatConcept} from './rolMandaatAdapter';
import {maakEenduidigePersoonIndex,vindDubbelePersoonSelecties} from '@/lib/relaties/ondernemingsKoppelingen';

import {validatePreviewWeights} from './bitoStandardScoringReview.mjs';
import {projectR2WeightedReview} from './matchingR2WeightedReview';

type Access = {userId:string; scopeRevision:string};
type Source = {input:ObjectCandidateReadInput; criteria:ReadonlyMap<string,readonly Rendementscriterium[]>; names:ReadonlyMap<string,string>; complete:boolean; scopeRevision:string;
  contacts?:readonly {id:string;relatieId:string;persoonId?:string|null}[];activeLinked?:readonly string[]};
export type LinkInput={object_id:string;relation_id:string;profile_id:string|null;revision:string;shared_relations:string[]};
export interface MatchingPorts {
  authorize(bearer:string,objectId:string):Promise<Access|null>;
  // Optional coherent authorized source: one fresh read, never a cached bearer.
  readAuthorized?(bearer:string,objectId:string):Promise<{access:Access;source:Source}>;
  // Use the caller's bearer for all RLS-scoped reads. scopeRevision must
  // cover permissions AND all matching inputs, not merely the object stamp.
  readComplete(bearer:string,access:Access,objectId:string):Promise<Source>;
  // Only an explicitly configured staging adapter may supply this port.
  link?(bearer:string,input:LinkInput):Promise<unknown>;
  newId():string;
  now():number;
}
type Stored = {userId:string; revision:string; expires:number; snapshot:MatchingSnapshot};
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
export class MatchingDenied extends Error {}
export class MatchingStale extends Error {}
export class MatchingUncertain extends Error {}
export class MatchingReadService {
  private snapshots=new Map<string,Stored>();
  private linking=new Set<string>();
  constructor(private readonly ports:MatchingPorts,private readonly ticket?:MatchingSnapshotTicket) {
    if(ticket&&ports.link)throw Error('Stateless matching is read-only');
  }
  private validateToken(token:string) {
    if(typeof token!=='string'||!token.trim()||token.length>8192)throw new MatchingDenied('access denied');
  }
  private validateAccess(a:Access|null):Access {
    if(!a||!uuid(a.userId)||typeof a.scopeRevision!=='string'||!a.scopeRevision.trim())throw new MatchingDenied('access denied');
    return a;
  }
  private async access(token:string,objectId:string):Promise<Access> {
    this.validateToken(token);
    return this.validateAccess(await this.ports.authorize(token,objectId));
  }
  private async authorizedSource(token:string,objectId:string):Promise<{access:Access;source:Source}> {
    this.validateToken(token);
    if(this.ports.readAuthorized) {
      const result=await this.ports.readAuthorized(token,objectId);
      const access=this.validateAccess(result.access);
      if(!result.source||result.source.scopeRevision!==access.scopeRevision||result.source.input.object.id!==objectId)
        throw new MatchingStale('source changed');
      return {access,source:result.source};
    }
    const access=await this.access(token,objectId);
    return {access,source:await this.ports.readComplete(token,access,objectId)};
  }
  private buildSnapshot(source:Source,access:Access,objectId:string,id:string):MatchingSnapshot {
      if(!source.complete||source.input.object.id!==objectId||source.scopeRevision!==access.scopeRevision)
        throw new MatchingStale('incomplete source');
      const ids=source.input.relaties.map(r=>r.id), known=new Set(ids);
      const profileOwners=new Map(source.input.zoekprofielen.map(p=>[p.id,p.relatieId]));
      if(ids.length>50000||known.size!==ids.length||ids.some(id=>!uuid(id)||!source.names.get(id))||
        source.input.zoekprofielen.length>100000||source.input.zoekprofielen.some(p=>!uuid(p.id)||!known.has(p.relatieId))||
        profileOwners.size!==source.input.zoekprofielen.length||
        [...source.criteria].some(([id,rows])=>!known.has(id)||rows.some(c=>c.relatieId!==id||
          (c.zoekprofielId!==null&&profileOwners.get(c.zoekprofielId)!==id))))throw new MatchingStale('invalid source');
      // Keep results private to this process and detached from mutable source data.
      const rows=structuredClone(berekenObjectKandidaatReadModel(source.input,source.criteria));
      const snapshot:MatchingSnapshot={id,objectId:objectId,complete:true,rows,names:new Map(source.names),decisions:structuredClone(source.input.besluiten),weightedReview:source.input.weightedReview};
      return snapshot;
  }
  private async reconstruct(access:Access,source:Source,objectId:string,id:string|null):Promise<Stored> {
    if(!this.ticket)throw new MatchingStale('refresh required');
    const scope={userId:access.userId,objectId,revision:access.scopeRevision};
    const now=this.ports.now();
    const issued=id===null?await this.ticket.issue(scope,now):{id,expires:await this.ticket.verify(id,scope,now)};
    if(issued.expires===null||this.ports.now()>=issued.expires)throw new MatchingStale('refresh required');
    return {userId:access.userId,revision:access.scopeRevision,expires:issued.expires,
      snapshot:this.buildSnapshot(source,access,objectId,issued.id)};
  }
  async read(bearer:string,raw:unknown) {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new MatchingStale('invalid request');
    const q=raw as MatchingPageQuery;
    if(Object.keys(q).sort().join(',')!=='object_id,page,snapshot_id'||!uuid(q.object_id)||
      !Number.isSafeInteger(q.page)||q.page<1||q.page>2000||
      (q.snapshot_id!==null&&!uuid(q.snapshot_id))||(q.snapshot_id===null&&q.page!==1))throw new MatchingStale('invalid request');
    const initial=q.snapshot_id===null||this.ticket?await this.authorizedSource(bearer,q.object_id):null;
    const access=initial?.access??await this.access(bearer,q.object_id);
    const now=this.ports.now();
    for(const [id,s] of this.snapshots)if(s.expires<=now)this.snapshots.delete(id);
    let stored:Stored;
    if(this.ticket) {
      stored=await this.reconstruct(access,initial!.source,q.object_id,q.snapshot_id);
    } else if(q.snapshot_id!==null) {
      const current=this.snapshots.get(q.snapshot_id);
      if(!current||current.userId!==access.userId||current.snapshot.objectId!==q.object_id||current.revision!==access.scopeRevision)
        throw new MatchingStale('refresh required');
      stored=current;
    } else {
      const source=initial!.source;
      const snapshot=this.buildSnapshot(source,access,q.object_id,this.ports.newId());
      if(!uuid(snapshot.id)||this.snapshots.has(snapshot.id))throw new MatchingStale('invalid snapshot identity');
      stored={userId:access.userId,revision:access.scopeRevision,expires:this.ports.now()+120000,snapshot};
    }
    const result=projectMobileMatching(stored.snapshot,q);
    // Recheck identity, access and source/authorization revision after computation.
    const recheck=await this.access(bearer,q.object_id);
    if(recheck.userId!==stored.userId||recheck.scopeRevision!==stored.revision||this.ports.now()>=stored.expires)
      throw new MatchingStale('refresh required');
    if(!this.ticket&&q.snapshot_id!==null&&this.snapshots.get(q.snapshot_id)!==stored)throw new MatchingStale('refresh required');
    if(!this.ticket&&q.snapshot_id===null) {
      // Bounded per-process ephemeral cache. Eviction requires explicit refresh.
      for(const [id,s] of this.snapshots)if(s.userId===stored.userId&&s.snapshot.objectId===q.object_id)this.snapshots.delete(id);
      while(this.snapshots.size>=16)this.snapshots.delete(this.snapshots.keys().next().value!);
      this.snapshots.set(stored.snapshot.id,stored);
    }
    return result;
  }
  // Simulation only, full ranking from one authorized snapshot; no persistence or ticket for writes.
  async simulateWeights(bearer:string,raw:unknown){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new MatchingStale('invalid simulation');
    const q=raw as {object_id:string;weights:unknown};
    if(Object.keys(q).sort().join(',')!=='object_id,weights'||!uuid(q.object_id))throw new MatchingStale('invalid simulation');
    let weights:Readonly<Record<string,number>>;
    try{weights=validatePreviewWeights(q.weights);}catch{throw new MatchingStale('invalid weights');}
    const {access,source}=await this.authorizedSource(bearer,q.object_id);
    if(!source.input.weightedReview||source.input.supplementalReview===undefined)throw new MatchingDenied('simulation unavailable');
    const before=this.buildSnapshot(source,access,q.object_id,this.ports.newId());
    const after=this.buildSnapshot({...source,input:{...source.input,previewWeights:weights,correctionContext:undefined}},access,q.object_id,this.ports.newId());
    const originals=new Map(before.rows.map((r,i)=>[r.relatieId,{r,rank:i+1}]));
    if(after.rows.length!==before.rows.length||after.rows.some(r=>!originals.has(r.relatieId)))throw new MatchingStale('candidate scope changed');
    const rows=after.rows.slice(0,25).map((r,i)=>{
      const original=originals.get(r.relatieId)!;
      if(!r.weighted||!original.r.weighted)throw new MatchingStale('score unavailable');
      const company=source.names.get(r.relatieId);
      if(!company||company.length>250)throw new MatchingStale('invalid name');
      return {relation_id:r.relatieId,company,before_rank:original.rank,after_rank:i+1,before_score:original.r.weighted.score,after_score:r.weighted.score,before_coverage:original.r.weighted.coverage,after_coverage:r.weighted.coverage,profile_changed:original.r.besteRoute.zoekprofielId!==r.besteRoute.zoekprofielId};
    });
    const check=await this.access(bearer,q.object_id);
    if(check.userId!==access.userId||check.scopeRevision!==access.scopeRevision)throw new MatchingStale('source changed');
    return {object_id:q.object_id,weights,total:after.rows.length,rows,persisted:false,read_only:true};
  }
  // A diagnostic for a manually selected party, not a link authorization.
  async assess(bearer:string,raw:unknown) {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new MatchingStale('invalid assessment');
    const q=raw as {object_id:string;relation_id:string};
    if(Object.keys(q).sort().join(',')!=='object_id,relation_id'||!uuid(q.object_id)||!uuid(q.relation_id))
      throw new MatchingStale('invalid assessment');
    const {access,source}=await this.authorizedSource(bearer,q.object_id);
    if(!source.complete||source.input.object.id!==q.object_id||source.scopeRevision!==access.scopeRevision)
      throw new MatchingStale('incomplete source');
    // Do not disclose history or identity for a relation outside the visible source.
    if(!source.input.relaties.some(r=>r.id===q.relation_id&&!r.softDeletedAt))throw new MatchingDenied('access denied');
    const result=beoordeelHandmatigGeselecteerdeRelatie(source.input,source.criteria,q.relation_id);
    const routes=(result.beoordeling?.financieleRoutes??[]).map(r=>({
      profile_id:r.route.zoekprofielId,profile:r.route.naam,priority:r.prioriteit,qualification:r.route.kwalificatie,
      evidence:r.route.toelichting.matcht,review:r.route.toelichting.controleer,differences:r.route.toelichting.afwijkend,
      yield_status:r.rendement.status,yield_explanation:r.rendement.uitleg,...(r.correction?{score_correction:r.correction}:{}),
      ...(source.input.weightedReview?{weighted_review:r.weighted??projectR2WeightedReview(r.kwaliteit,r.route)}:{}),
      quality:r.kwaliteit?{criteria:r.kwaliteit.onderdelen,matching:r.kwaliteit.passend,
        different:r.kwaliteit.afwijkend,assessed:r.kwaliteit.beoordeeld,total:r.kwaliteit.totaal,fit:r.kwaliteit.aansluiting}:null
    }));
    if(routes.length>200)throw new MatchingStale('assessment too large');
    const response={engine:'r2-manual-assessment-v1',object_id:q.object_id,relation_id:q.relation_id,
      status:result.status,already_linked:result.reedsGekoppeld,decision:result.besluit,read_only:true,routes};
    if(new TextEncoder().encode(JSON.stringify(response)).byteLength>1048576)throw new MatchingStale('assessment too large');
    const after=await this.access(bearer,q.object_id);
    if(after.userId!==access.userId||after.scopeRevision!==access.scopeRevision)throw new MatchingStale('refresh required');
    return response;
  }

  // A read-only intent, NEVER a candidate write or authorization ticket.
  // The actual linking transaction must independently revalidate these facts.
  async prepareSelection(bearer:string,raw:unknown) {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new MatchingStale('invalid selection');
    const q=raw as {object_id:string;snapshot_id:string;relation_id:string;profile_id:string|null;rank:number};
    if(Object.keys(q).sort().join(',')!=='object_id,profile_id,rank,relation_id,snapshot_id'||
      !uuid(q.object_id)||!uuid(q.snapshot_id)||!uuid(q.relation_id)||(q.profile_id!==null&&!uuid(q.profile_id))||
      !Number.isSafeInteger(q.rank)||q.rank<1||q.rank>50000)throw new MatchingStale('invalid selection');
    // Reject missing/expired snapshots only after a fresh authorized read.
    // One coherent snapshot replaces the separate initial authorization + source calls.
    const {access,source}=await this.authorizedSource(bearer,q.object_id);
    const stored=this.ticket?await this.reconstruct(access,source,q.object_id,q.snapshot_id):this.snapshots.get(q.snapshot_id);
    if(!stored||stored.userId!==access.userId||stored.revision!==access.scopeRevision||
      stored.snapshot.objectId!==q.object_id||this.ports.now()>=stored.expires)throw new MatchingStale('refresh required');
    const previous=stored.snapshot.rows[q.rank-1];
    if(!previous||previous.relatieId!==q.relation_id||previous.besteRoute.zoekprofielId!==q.profile_id)throw new MatchingStale('refresh required');
    if(!source.complete||source.input.object.id!==q.object_id||source.scopeRevision!==stored.revision||
      !source.contacts||!source.activeLinked)throw new MatchingStale('source unavailable');
    const current=berekenObjectKandidaatReadModel(source.input,source.criteria)[q.rank-1];
    if(!current||current.relatieId!==q.relation_id||current.besteRoute.zoekprofielId!==q.profile_id||
      source.input.reedsGekoppeld.has(q.relation_id)||source.input.besluiten[q.relation_id]?.status==='afgewezen')
      throw new MatchingStale('refresh required');
    const handoff=maakKandidaatConcept(source.input.object,current,current.besteRoute.key);
    if(!handoff.ok)throw new MatchingStale('selection requires review');
    const shared=vindDubbelePersoonSelecties([q.relation_id],source.activeLinked,maakEenduidigePersoonIndex(source.contacts));
    const after=await this.access(bearer,q.object_id);
    if(after.userId!==stored.userId||after.scopeRevision!==stored.revision||this.ports.now()>=stored.expires||
      (!this.ticket&&this.snapshots.get(q.snapshot_id)!==stored))throw new MatchingStale('refresh required');
    return {object_id:q.object_id,relation_id:q.relation_id,profile_id:q.profile_id,snapshot_id:q.snapshot_id,
      rank:q.rank,controls:handoff.concept.controles,shared_relationships:shared,read_only:true,linked:false};
  }

  async confirmSelection(bearer:string,raw:unknown) {
    if(this.ticket||!this.ports.link)throw new MatchingDenied('write disabled');
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new MatchingStale('invalid confirmation');
    const q=raw as {object_id:string;snapshot_id:string;relation_id:string;profile_id:string|null;rank:number;confirmed:boolean;shared_relations:string[]};
    if(Object.keys(q).sort().join(',')!=='confirmed,object_id,profile_id,rank,relation_id,shared_relations,snapshot_id'||
       q.confirmed!==true||!Array.isArray(q.shared_relations)||q.shared_relations.length>50000||
       !q.shared_relations.every(uuid)||new Set(q.shared_relations).size!==q.shared_relations.length||
       !uuid(q.snapshot_id))throw new MatchingStale('invalid confirmation');
    if(this.linking.has(q.snapshot_id))throw new MatchingStale('selection in progress');
    this.linking.add(q.snapshot_id);
    try {
      const intent=await this.prepareSelection(bearer,{object_id:q.object_id,snapshot_id:q.snapshot_id,relation_id:q.relation_id,profile_id:q.profile_id,rank:q.rank});
      const shared=[...new Set(intent.shared_relationships.flat().filter(id=>id!==q.relation_id))].sort();
      if(JSON.stringify(shared)!==JSON.stringify([...q.shared_relations].sort()))throw new MatchingStale('shared person review required');
      const stored=this.snapshots.get(q.snapshot_id);
      if(!stored||this.ports.now()>=stored.expires||!/^[a-f0-9]{64}$/.test(stored.revision))throw new MatchingStale('refresh required');
      // Consume before dispatch. Never replay a possibly committed operation.
      this.snapshots.delete(q.snapshot_id);
      let result:unknown;
      try {result=await this.ports.link(bearer,{object_id:q.object_id,relation_id:q.relation_id,profile_id:q.profile_id,revision:stored.revision,shared_relations:shared});}
      catch(e){if(e instanceof MatchingDenied||e instanceof MatchingStale)throw e;throw new MatchingUncertain('verify candidate dossier');}
      if(!result||typeof result!=='object'||Array.isArray(result))throw new MatchingUncertain('verify candidate dossier');
      const receipt=result as Record<string,unknown>;
      if(['stale','duplicate','historical_review','shared_review','invalid'].includes(String(receipt.outcome))&&Object.keys(receipt).length===1)return receipt;
      if(Object.keys(receipt).sort().join(',')!=='id,object_id,outcome,profile_id,relation_id,updated_at'||
        receipt.outcome!=='confirmed'||!uuid(receipt.id)||receipt.object_id!==q.object_id||receipt.relation_id!==q.relation_id||receipt.profile_id!==q.profile_id||
        typeof receipt.updated_at!=='string'||!Number.isFinite(Date.parse(receipt.updated_at)))throw new MatchingUncertain('verify candidate dossier');
      return receipt;
    }finally{this.linking.delete(q.snapshot_id);}
  }

}
