// V90 integration candidate. Server-only composition; NOT a deployment.
// The infrastructure must supply a genuinely authenticated SERIALIZABLE
// database transaction, a trusted current policy/context provider and
// restricted durable history storage. Never substitute service-role reads.
import {MatchingCRMReadBridge,type MatchingCRMContextPort} from './matchingCRMReadBridge';
import {MatchingDenied,MatchingStale,type MatchingPorts} from './matchingReadService';
import {decodeMatchingSource,sourceRevision,uuid} from './matchingSourceAdapter';
import type {V2Correction} from './matchingV2CorrectionOverlay';
import type {V2WeightRecord} from './matchingV2WeightStore';
import type {EditTransaction,MatchingEditPort,Route} from './matchingEditService';
import {previewMatching,type Policy} from './matchingPolicy';
type Append=Parameters<EditTransaction['append']>[0];
type Context=EditTransaction['context'];
export interface AuthorizedMatchingTransaction {
 context:Context;
 sessionId?:string;
 queryV2Source?(objectId:string):Promise<{base:unknown;extended:unknown}>;
 readV2Weights?():Promise<V2WeightRecord>;
 readV2Corrections?(objectId:string,allowed:ReadonlySet<string>):Promise<ReadonlyMap<string,V2Correction>>;
 appendV2Correction?(record:V2Correction,expected:string|null,allowed:ReadonlySet<string>):Promise<V2Correction>;
 readV2WeightVersion?(id:string):Promise<V2WeightRecord>;
 activateV2Weights?(input:{expected:string;weights:unknown;reason:string;restoredFrom:string|null}):Promise<V2WeightRecord>;
 isolation:'serializable';
 role:'authenticated';
 // This must execute on the SAME connection/transaction as history storage.
 querySource(sql:string,params:readonly string[]):Promise<readonly {source:unknown}[]>;
 matchingContext:MatchingCRMContextPort;
 // Read current explicitly provisioned policy using the same authorized transaction.
 readRankingPolicy?():Promise<Policy>;
 rankingAdminAllowed?():Promise<boolean>;
 activateRankingPolicy?(expected:string,next:Policy):Promise<Policy>;
 // Optional V91B canonical candidate linking, same authenticated transaction.
 // Revision is the JS canonical source hash; the runtime obtains the exact
 // PostgreSQL revision internally from the same authorized snapshot.
 linkCandidate?(input:{objectId:string;relationId:string;profileId:string|null;revision:string;sharedRelations:readonly string[]}):Promise<unknown>;
 // Object-specific unlinked suggestion decisions only; never pipeline status.
 decideCandidates?(input:{objectId:string;relationIds:readonly string[];revision:string;status:'interessant'|'afgewezen';reason:string|null}):Promise<unknown>;
 // Trusted storage only: atomically compare the route, policy, source and
 // history head, append the centrally computed assessment, return its UUID.
 appendAssessment(record:Append & {result:ReturnType<typeof previewMatching>}):Promise<string>;
}
export interface AuthorizedMatchingDatabase {
 transaction<T>(bearer:string,mode:'read'|'write',fn:(tx:AuthorizedMatchingTransaction)=>Promise<T>):Promise<T>;
}
const SOURCE_SQL='SELECT public.bito_matching_source_v1($1::uuid) AS source';
const sameRoute=(a:Route,b:Route)=>a.objectId===b.objectId&&a.relationId===b.relationId&&a.profileId===b.profileId;
export function createMatchingCRMEditPort(db:AuthorizedMatchingDatabase):MatchingEditPort {
 return {
  transaction:async(bearer,mode,fn)=>db.transaction(bearer,mode,async tx=>{
   const context=tx.context;
   if(tx.isolation!=='serializable'||tx.role!=='authenticated'||!uuid(context.actorId)||!uuid(context.requestId)||
     typeof context.asOf!=='string'||!Number.isFinite(Date.parse(context.asOf))||new Date(context.asOf).toISOString()!==context.asOf)
     throw new MatchingDenied('authorized transaction required');
   const snapshot=async(token:string,objectId:string)=>{
    if(token!==bearer||!uuid(objectId))throw new MatchingDenied('access denied');
    const rows=await tx.querySource(SOURCE_SQL,[objectId]);
    if(rows.length!==1)throw new MatchingStale('source unavailable');
    const raw=rows[0].source;
    const source=decodeMatchingSource(raw,objectId);
    if(source.actor!==context.actorId)throw new MatchingDenied('actor changed');
    const revision=await sourceRevision(raw);
    return {access:{userId:source.actor,scopeRevision:revision},source:{...source,scopeRevision:revision}};
   };
   const ports:MatchingPorts={
    readAuthorized:snapshot,
    authorize:async(token,id)=>(await snapshot(token,id)).access,
    readComplete:async(token,access,id)=>{
     const next=await snapshot(token,id);
     if(next.access.userId!==access.userId||next.access.scopeRevision!==access.scopeRevision)throw new MatchingStale('source changed');
     return next.source;
    },
    newId:()=>context.requestId,now:()=>Date.parse(context.asOf)
   };
   const bridge=new MatchingCRMReadBridge(ports,tx.matchingContext);
   const load=(route:Route)=>bridge.loadEditState(bearer,route,context.actorId);
   let wrote=false;
   return fn({context,load,append:async record=>{
    if(mode!=='write'||wrote||record.context.actorId!==context.actorId||record.context.requestId!==context.requestId||
     record.context.asOf!==context.asOf||!sameRoute(record.expected.scope,record.input.scope)||
     record.expected.scope.sourceRevision!==record.input.scope.sourceRevision)throw new MatchingDenied('append denied');
    const before=await load(record.input.scope);
    if(!before.canWrite||before.headId!==record.expectedHeadId||before.snapshot.editRevision!==record.expected.editRevision||
     before.snapshot.input.scope.sourceRevision!==record.expected.scope.sourceRevision||
     before.snapshot.input.policy.revision!==record.expected.policyRevision)throw new MatchingStale('stale assessment');
    const id=await tx.appendAssessment({...record,result:previewMatching(record.input)});
    if(id!==context.requestId)throw new MatchingStale('invalid assessment receipt');
    wrote=true;
    const after=await load(record.input.scope);
    if(after.headId!==id||after.history[0]?.id!==id)throw new MatchingStale('unconfirmed assessment');
    return after;
   }});
  })
 };
}
