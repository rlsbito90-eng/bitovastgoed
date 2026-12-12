// V90 concrete SQL transaction adapter. Server-only; not deployed.
// The pool must use the dedicated restricted login, TLS verification, and
// one checked-out connection for the entire transaction. Never use postgres,
// service_role, or a connection that changes between individual queries.
import type {AuthorizedMatchingDatabase} from './matchingCRMEditPort';
import {decodeMatchingSource,sourceRevision,uuid} from './matchingSourceAdapter';
import {selectMatchingSettings,type Policy} from './matchingPolicy';
import type {Context} from './matchingCRMReadBridge';
import {readV2WeightHead,readV2WeightVersion,saveV2WeightRevision} from './matchingV2WeightStore';
import {readV2CorrectionHeads,appendV2Correction} from './matchingV2CorrectionStore';
import {loadV2RuntimeSource} from './matchingV2RuntimeSource';
import type {AssessmentRecord} from './matchingHistory';
export interface RuntimeConnection {
 query(sql:string,params?:readonly unknown[]):Promise<{rows:Record<string,unknown>[]}>;
 release(destroy?:boolean):void;
}
export interface RuntimePool {connect():Promise<RuntimeConnection>}
export type VerifiedSession={actorId:string;sessionId:string;expiresAt:number;aal:'aal1'|'aal2'};
export interface RuntimeAuth {
 // Verify JWT issuer/signature/expiry AND current session, not decoded claims.
 // No service credentials or unverified caller-provided identity.
 verify(bearer:string):Promise<VerifiedSession|null>;
}
const SOURCE='SELECT public.bito_matching_source_v1($1::uuid) AS source';
const validSession=(s:VerifiedSession|null):s is VerifiedSession=>!!s&&uuid(s.actorId)&&uuid(s.sessionId)&&
 Number.isFinite(s.expiresAt)&&s.expiresAt>Date.now()&&['aal1','aal2'].includes(s.aal);
const sameSession=(a:VerifiedSession,b:VerifiedSession)=>a.actorId===b.actorId&&a.sessionId===b.sessionId&&a.aal===b.aal;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const keys=['vastgoedtype','koopsom'];
function evidenceRules(v:unknown):v is Context['rules']{
 return object(v)&&Object.entries(v).every(([k,r])=>keys.includes(k)&&object(r)&&Object.keys(r).sort().join(',')==='confirmed,importance'&&typeof r.confirmed==='boolean'&&['hard','voorkeur','geen_voorkeur'].includes(String(r.importance)));
}
function evidenceFacts(v:unknown):v is Context['facts']{
 return object(v)&&Object.entries(v).every(([k,f])=>keys.includes(k)&&typeof f==='boolean');
}
// Narrow explicit evidence binding. Relation/contact changes are not evidence
// for these two supported criteria. No unsupported extension is silently added.
export async function matchingEvidenceRevision(raw:unknown,scope:{objectId:string;relationId:string;profileId:string|null}){
 if(!object(raw)||!Array.isArray(raw.object)||!Array.isArray(raw.profiles)||scope.profileId===null)throw Error('evidence unavailable');
 const o=raw.object.find(v=>object(v)&&v.id===scope.objectId);
 const p=raw.profiles.find(v=>object(v)&&v.id===scope.profileId&&v.relatie_id===scope.relationId&&v.status==='actief');
 if(!object(o)||!object(p))throw Error('evidence unavailable');
 return sourceRevision({objectId:scope.objectId,relationId:scope.relationId,profileId:scope.profileId,
  propertyType:o.property_type_id??null,price:o.vraagprijs??null,profileTypes:p.property_type_ids??null,
  min:p.prijs_min??null,max:p.prijs_max??null});
}
export function createRuntimeDatabase(pool:RuntimePool,auth:RuntimeAuth):AuthorizedMatchingDatabase{
 return {async transaction(bearer,mode,fn){
  const verified=await auth.verify(bearer);
  if(!validSession(verified))throw Error('access denied');
  const db=await pool.connect();let open=false,committed=false,destroy=false;
  try{
   await db.query(mode==='read'?'BEGIN ISOLATION LEVEL SERIALIZABLE READ ONLY':'BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE');open=true;
   const check=await db.query("SELECT session_user::text AS login, current_user::text AS role, current_setting('transaction_isolation') AS isolation, pg_catalog.gen_random_uuid()::text AS request_id, to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS as_of");
   const meta=check.rows[0];
   if(check.rows.length!==1||meta.login!=='bito_matching_login'||meta.role!==meta.login||meta.isolation!=='serializable'||!uuid(meta.request_id)||typeof meta.as_of!=='string')throw Error('restricted runtime login required');
   const context={actorId:verified.actorId,requestId:meta.request_id,asOf:meta.as_of};
   const claims=JSON.stringify({sub:verified.actorId,role:'authenticated',session_id:verified.sessionId,aal:verified.aal,is_anonymous:false});
   await db.query("SELECT set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true),set_config('statement_timeout','12000',true),set_config('lock_timeout','3000',true)",[claims,verified.actorId]);
   const switchRole=async(role:'authenticated'|'bito_matching_runtime')=>{
    await db.query(role==='authenticated'?'SET LOCAL ROLE authenticated':'SET LOCAL ROLE bito_matching_runtime');
   };
   let source:{id:string;raw:unknown;revision:string}|null=null;
   let scopeCache:{scope:Context['scope'];contextId:string;headId:string|null;revision:string;canWrite:boolean}|null=null;
   let appended=false,linked=false,decided=false,policyActivated=false;
   const result=await fn({
    context,sessionId:verified.sessionId,isolation:'serializable',role:'authenticated',
    async queryV2Source(id){
     if(!uuid(id)||(source&&source.id!==id))throw Error('invalid scope');
     await switchRole('authenticated');
     const r=await db.query(SOURCE,[id]);
     if(r.rows.length!==1)throw Error('source unavailable');
     const base=r.rows[0].source;if(decodeMatchingSource(base,id).actor!==context.actorId)throw Error('actor changed');
     const extended=await loadV2RuntimeSource(db,base,id);
     source={id,raw:base,revision:await sourceRevision(base)};
     return {base,extended};
    },
    async readV2Corrections(id,allowed){if(!source||source.id!==id)throw Error('authorized source required');await switchRole('bito_matching_runtime');return readV2CorrectionHeads(db,context.actorId,id,allowed);},
    async appendV2Correction(record,expected,allowed){
     if(mode!=='write'||!source||source.id!==record.object_id||record.actor_id!==context.actorId||record.id!==context.requestId||record.recorded_at!==context.asOf||linked||appended||decided||policyActivated)throw Error('correction denied');
     await switchRole('bito_matching_runtime');appended=true;return appendV2Correction(db,record,expected,allowed);
    },
    async readV2Weights(){if(!source)throw Error('authorized source required');await switchRole('bito_matching_runtime');return readV2WeightHead(db);},
    async readV2WeightVersion(id){if(!source)throw Error('authorized source required');await switchRole('bito_matching_runtime');return readV2WeightVersion(db,id);},
    async activateV2Weights(input){
     if(mode!=='write'||!source||linked||appended||decided||policyActivated)throw Error('policy activation denied');
     await switchRole('bito_matching_runtime');policyActivated=true;
     return saveV2WeightRevision(db,context.actorId,context.requestId,input);
    },
    async querySource(sql,params){
     if(sql!==SOURCE||params.length!==1||!uuid(params[0])||(source&&source.id!==params[0]))throw Error('invalid source query');
     await switchRole('authenticated');
     const r=await db.query(SOURCE,params);
     if(r.rows.length!==1)throw Error('source unavailable');
     const raw=r.rows[0].source,decoded=decodeMatchingSource(raw,params[0]);
     if(decoded.actor!==context.actorId)throw Error('actor changed');
     source={id:params[0],raw,revision:await sourceRevision(raw)};
     return [{source:raw}];
    },
    async linkCandidate(input){
     if(mode!=='write'||linked||appended||decided||policyActivated||!source||source.id!==input.objectId||source.revision!==input.revision||
      !uuid(input.relationId)||(input.profileId!==null&&!uuid(input.profileId))||
      !Array.isArray(input.sharedRelations)||input.sharedRelations.length>200||!input.sharedRelations.every(uuid)||
      new Set(input.sharedRelations).size!==input.sharedRelations.length)throw Error('link denied');
     await switchRole('authenticated');
     const revisionResult=await db.query('SELECT public.bito_matching_revision_v1($1::uuid) AS snapshot',[input.objectId]);
     const snapshot=revisionResult.rows[0]?.snapshot;
     if(revisionResult.rows.length!==1||!object(snapshot)||typeof snapshot.revision!=='string'||!/^[a-f0-9]{64}$/.test(snapshot.revision)||
        await sourceRevision(snapshot.source)!==input.revision||decodeMatchingSource(snapshot.source,input.objectId).actor!==context.actorId)
      throw Error('source changed');
     // PostgreSQL digest is not the JS canonical JSON digest. Obtain it from
     // the same transaction, never send a client-computed digest to SQL.
     linked=true;
     const r=await db.query('SELECT public.bito_matching_link_v1($1::uuid,$2::uuid,$3::uuid,$4::text,$5::uuid[]) AS receipt',[input.objectId,input.relationId,input.profileId,snapshot.revision,[...input.sharedRelations]]);
     const receipt=r.rows[0]?.receipt;
     if(r.rows.length!==1||!object(receipt))throw Error('unconfirmed link');
     if(receipt.outcome!=='confirmed'){
      if(Object.keys(receipt).length===1&&['stale','duplicate','historical_review','shared_review','invalid','unsupported'].includes(String(receipt.outcome)))return receipt;
      throw Error('unconfirmed link');
     }
     if(Object.keys(receipt).sort().join(',')!=='id,object_id,outcome,profile_id,relation_id,updated_at'||
        !uuid(receipt.id)||receipt.object_id!==input.objectId||receipt.relation_id!==input.relationId||receipt.profile_id!==input.profileId||
        typeof receipt.updated_at!=='string')throw Error('invalid link receipt');
     const check=await db.query("SELECT id::text,object_id::text,relatie_id::text,zoekprofiel_id::text,updated_at::text AS version,pipeline_fase::text,interesse_niveau::text,matchscore,teaser_verstuurd,nda_verstuurd,nda_getekend,informatie_gedeeld,fee_akkoord FROM public.object_pipeline WHERE id=$1::uuid AND object_id=$2::uuid AND relatie_id=$3::uuid AND updated_at=$4::timestamptz AND soft_deleted_at IS NULL",[receipt.id,input.objectId,input.relationId,receipt.updated_at]);
     const row=check.rows[0];
     if(check.rows.length!==1||row.id!==receipt.id||row.object_id!==input.objectId||row.relatie_id!==input.relationId||row.zoekprofiel_id!==input.profileId||
        row.pipeline_fase!=='match_gevonden'||row.interesse_niveau!=='lauw'||row.matchscore!==null||
        ['teaser_verstuurd','nda_verstuurd','nda_getekend','informatie_gedeeld','fee_akkoord'].some(k=>row[k]!==false))throw Error('unconfirmed candidate readback');
     return receipt;
    },
    async decideCandidates(input){
     if(mode!=='write'||linked||appended||decided||policyActivated||!source||source.id!==input.objectId||source.revision!==input.revision||
       !Array.isArray(input.relationIds)||input.relationIds.length<1||input.relationIds.length>25||!input.relationIds.every(uuid)||new Set(input.relationIds).size!==input.relationIds.length||
       !(input.status==='interessant'&&input.reason===null||input.status==='afgewezen'&&typeof input.reason==='string'&&['type','locatie','budget','rendement','strategie','huursituatie','staat','overig'].includes(input.reason)))throw Error('decision denied');
     await switchRole('authenticated');
     const prior=decodeMatchingSource(source.raw,input.objectId);
     if(input.relationIds.some(id=>!prior.names.has(id)||prior.input.reedsGekoppeld.has(id)||prior.input.besluiten[id]?.status==='afgewezen'))throw Error('decision source changed');
     // Keep the existing unique relation/object pair and RLS. No pipeline,
     // contact, deal, commercial flags, notes or profile writes.
     decided=true;
     const params=[input.objectId,[...input.relationIds],input.status,input.reason];
     const changes=await db.query("INSERT INTO public.relatie_object_matchbesluiten AS d(object_id,relatie_id,status,reden_code,updated_at) SELECT $1::uuid,ids.id,$3::text,$4::text,clock_timestamp() FROM unnest($2::uuid[]) AS ids(id) WHERE NOT EXISTS (SELECT 1 FROM public.object_pipeline p WHERE p.object_id=$1::uuid AND p.relatie_id=ids.id AND p.soft_deleted_at IS NULL) ON CONFLICT(relatie_id,object_id) DO UPDATE SET status=EXCLUDED.status,reden_code=EXCLUDED.reden_code,updated_at=EXCLUDED.updated_at WHERE d.status='interessant' RETURNING relatie_id::text AS relation_id,status,reden_code AS reason",params);
     const exactRows=(rows:Record<string,unknown>[])=>rows.length===input.relationIds.length&&new Set(rows.map(r=>r.relation_id)).size===rows.length&&rows.every(r=>typeof r.relation_id==='string'&&input.relationIds.includes(r.relation_id)&&r.status===input.status&&r.reason===input.reason);
     if(!exactRows(changes.rows))throw Error('decision incomplete');
     const read=await db.query("SELECT relatie_id::text AS relation_id,status,reden_code AS reason FROM public.relatie_object_matchbesluiten WHERE object_id=$1::uuid AND relatie_id=ANY($2::uuid[])",params.slice(0,2));
     if(!exactRows(read.rows))throw Error('decision readback incomplete');
     const refreshed=await db.query(SOURCE,[input.objectId]);
     if(refreshed.rows.length!==1)throw Error('source readback unavailable');
     const verifiedSource=decodeMatchingSource(refreshed.rows[0].source,input.objectId);
     if(verifiedSource.actor!==context.actorId||input.relationIds.some(id=>verifiedSource.input.reedsGekoppeld.has(id)||verifiedSource.input.besluiten[id]?.status!==input.status||(verifiedSource.input.besluiten[id]?.redenCode??null)!==input.reason))throw Error('decision scope changed');
     return {outcome:'confirmed',object_id:input.objectId,relation_ids:[...input.relationIds],status:input.status,reason:input.reason};
    },
    async readRankingPolicy(){
     if(!source)throw Error('authorized source required');
     await switchRole('bito_matching_runtime');
     const result=await db.query("SELECT p.document AS policy FROM bito_matching_private.policy_head h JOIN bito_matching_private.policies p ON p.revision=h.revision WHERE h.singleton");
     if(result.rows.length!==1||!object(result.rows[0].policy))throw Error('approved ranking policy unavailable');
     const policy=result.rows[0].policy as Policy;
     selectMatchingSettings(policy,null);
     return structuredClone(policy);
    },
    async rankingAdminAllowed(){
     if(!source)return false;
     await switchRole('bito_matching_runtime');
     const result=await db.query("SELECT actor_id::text FROM bito_matching_private.ranking_admins WHERE actor_id=$1::uuid",[context.actorId]);
     return result.rows.length===1&&result.rows[0].actor_id===context.actorId;
    },
    async activateRankingPolicy(expected,next){
     if(mode!=='write'||linked||appended||decided||policyActivated||!source||typeof expected!=='string'||expected===next.revision)throw Error('policy activation denied');
     selectMatchingSettings(next,null);
     await switchRole('bito_matching_runtime');
     const allowed=await db.query("SELECT actor_id::text FROM bito_matching_private.ranking_admins WHERE actor_id=$1::uuid",[context.actorId]);
     if(allowed.rows.length!==1||allowed.rows[0].actor_id!==context.actorId)throw Error('policy activation denied');
     policyActivated=true;
     const inserted=await db.query("INSERT INTO bito_matching_private.policies(revision,document) VALUES($1,$2::jsonb) RETURNING revision",[next.revision,JSON.stringify(next)]);
     if(inserted.rows.length!==1||inserted.rows[0].revision!==next.revision)throw Error('policy insert unconfirmed');
     const saved=await db.query("UPDATE bito_matching_private.policy_head SET revision=$2 WHERE singleton AND revision=$1 RETURNING revision",[expected,next.revision]);
     if(saved.rows.length!==1||saved.rows[0].revision!==next.revision)throw Error('policy revision changed');
     const fresh=await db.query("SELECT p.document AS policy FROM bito_matching_private.policy_head h JOIN bito_matching_private.policies p ON p.revision=h.revision WHERE h.singleton");
     if(fresh.rows.length!==1||await sourceRevision(fresh.rows[0].policy)!==await sourceRevision(next))throw Error('policy readback unconfirmed');
     return fresh.rows[0].policy as Policy;
    },
    matchingContext:{async read(token,scope){
     if(token!==bearer||!source||source.id!==scope.objectId||source.revision!==scope.sourceRevision||!scope.profileId)return null;
     const evidence=await matchingEvidenceRevision(source.raw,scope);
     await switchRole('bito_matching_runtime');
     const r=await db.query("SELECT c.id::text AS id,c.revision,c.strategy,c.rules,c.facts,c.editable,g.can_write,p.document AS policy FROM bito_matching_private.contexts c JOIN bito_matching_private.grants g ON g.context_id=c.id AND g.actor_id=$4::uuid CROSS JOIN bito_matching_private.policy_head h JOIN bito_matching_private.policies p ON p.revision=h.revision WHERE c.object_id=$1::uuid AND c.relation_id=$2::uuid AND c.profile_id=$3::uuid AND c.evidence_revision=$5 AND h.singleton",[scope.objectId,scope.relationId,scope.profileId,context.actorId,evidence]);
     if(!r.rows.length)return null;
     const row=r.rows[0];
     if(r.rows.length!==1||!uuid(row.id)||typeof row.revision!=='string'||!evidenceRules(row.rules)||!evidenceFacts(row.facts)||
        !Array.isArray(row.editable)||row.editable.some(x=>x!=='koopsom')||typeof row.can_write!=='boolean'||
        !(row.strategy===null||['residentieel','commercieel','ontwikkeling'].includes(String(row.strategy)))||!object(row.policy))throw Error('invalid approved context');
     const policy=row.policy as Policy,strategy=row.strategy as Context['strategy'];
     selectMatchingSettings(policy,strategy);
     const h=await db.query("SELECT payload FROM bito_matching_private.assessments WHERE context_id=$1::uuid ORDER BY seq DESC LIMIT 50",[row.id]);
     const history=h.rows.map(x=>x.payload as AssessmentRecord),headId=history[0]?.id??null;
     const revision=await sourceRevision({context:row.revision,policy:policy.revision,headId,evidence});
     scopeCache={scope,contextId:row.id,headId,revision,canWrite:row.can_write};
     return {scope,actorId:context.actorId,revision,policy,strategy,rules:row.rules,facts:row.facts,history,
      editAccess:{headId,editRevision:revision,canWrite:row.can_write,editableBuyerCriteria:row.editable as ['koopsom']}};
    }},
    async appendAssessment(record){
     if(mode!=='write'||appended||linked||decided||policyActivated||!scopeCache||!scopeCache.canWrite||record.expectedHeadId!==scopeCache.headId||
        record.expected.editRevision!==scopeCache.revision||record.input.scope.objectId!==scopeCache.scope.objectId||
        record.input.scope.relationId!==scopeCache.scope.relationId||record.input.scope.profileId!==scopeCache.scope.profileId||
        record.context.requestId!==context.requestId||record.context.actorId!==context.actorId)throw Error('append denied');
     await switchRole('bito_matching_runtime');
     const payload:AssessmentRecord={id:context.requestId,actorId:context.actorId,recordedAt:context.asOf,previousId:record.expectedHeadId,engine:'v85-preview-v1',input:record.input,result:record.result};
     const r=await db.query("INSERT INTO bito_matching_private.assessments(id,context_id,previous_id,actor_id,recorded_at,policy_revision,source_revision,payload) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::timestamptz,$6,$7,$8::jsonb) RETURNING id::text AS id",[context.requestId,scopeCache.contextId,record.expectedHeadId,context.actorId,context.asOf,record.expected.policyRevision,record.expected.scope.sourceRevision,JSON.stringify(payload)]);
     if(r.rows.length!==1||r.rows[0].id!==context.requestId)throw Error('append unconfirmed');
     appended=true;return context.requestId;
    }
   });
   const after=await auth.verify(bearer);
   if(!validSession(after)||!sameSession(verified,after))throw Error('session changed');
   await db.query('COMMIT');committed=true;open=false;return result;
  }catch(e){
   if(open&&!committed){try{await db.query('ROLLBACK')}catch{destroy=true}}
   // On error do not reuse an uncertain connection or retry any write.
   destroy=true;throw e;
  }finally{db.release(destroy)}
 }};
}
