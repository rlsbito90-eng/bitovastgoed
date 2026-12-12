// Server-only V2 persistence candidate. Requires an already authorized,
// SERIALIZABLE restricted-runtime transaction. No production transport.
import {validatePreviewWeights} from './bitoStandardScoringReview.mjs';
import {uuid} from './matchingSourceAdapter';
import type {RuntimeConnection} from './matchingRuntimeDatabase';
export type V2Weights=Readonly<Record<string,number>>;
export type V2WeightRecord={revision:string;previous_revision:string|null;restored_from:string|null;weights:V2Weights};
const groups=['locatie','vastgoed','strategie','budget','rendement','aanvullend','financiering','transactiesnelheid'];
const cols=groups.join(',');
const projection="r.revision::text,r.previous_revision::text,r.restored_from::text,"+groups.map(k=>'r.'+k).join(',');
function decode(row:Record<string,unknown>):V2WeightRecord{
 if(!uuid(row.revision)||!(row.previous_revision===null||uuid(row.previous_revision))||!(row.restored_from===null||uuid(row.restored_from)))throw Error('invalid policy revision');
 return {revision:row.revision,previous_revision:row.previous_revision,restored_from:row.restored_from,weights:validatePreviewWeights(Object.fromEntries(groups.map(k=>[k,row[k]])))};
}
const same=(a:V2Weights,b:V2Weights)=>groups.every(k=>a[k]===b[k]);
export async function readV2WeightHead(db:RuntimeConnection){
 const r=await db.query('SELECT '+projection+' FROM bito_matching_private.v2_weight_head h JOIN bito_matching_private.v2_weight_revisions r ON r.revision=h.revision WHERE h.singleton');
 if(r.rows.length!==1)throw Error('approved V2 policy unavailable');
 return decode(r.rows[0]);
}
export async function readV2WeightVersion(db:RuntimeConnection,id:string){
 if(!uuid(id))throw Error('invalid policy revision');
 const r=await db.query('SELECT '+projection+' FROM bito_matching_private.v2_weight_revisions r WHERE r.revision=$1::uuid',[id]);
 if(r.rows.length!==1||r.rows[0].revision!==id)throw Error('unknown policy revision');
 return decode(r.rows[0]);
}
export async function v2RankingAdmin(db:RuntimeConnection,actor:string){
 if(!uuid(actor))return false;
 const a=await db.query('SELECT actor_id::text FROM bito_matching_private.ranking_admins WHERE actor_id=$1::uuid',[actor]);
 return a.rows.length===1&&a.rows[0].actor_id===actor;
}
export async function saveV2WeightRevision(db:RuntimeConnection,actor:string,id:string,input:{expected:string;weights:unknown;reason:string;restoredFrom:string|null}){
 if(!uuid(actor)||!uuid(id)||!uuid(input.expected)||id===input.expected||typeof input.reason!=='string'||input.reason.trim().length<1||input.reason.length>1000||input.reason.includes('\0')||!(input.restoredFrom===null||uuid(input.restoredFrom)))throw Error('invalid V2 policy update');
 const weights=validatePreviewWeights(input.weights);
 if(!await v2RankingAdmin(db,actor))throw Error('ranking administration denied');
 const prior=await readV2WeightHead(db);
 if(prior.revision!==input.expected||same(prior.weights,weights))throw Error('stale or unchanged policy');
 if(input.restoredFrom!==null&&!same((await readV2WeightVersion(db,input.restoredFrom)).weights,weights))throw Error('restore weights changed');
 const params=[id,prior.revision,input.restoredFrom,actor,input.reason.trim(),...groups.map(k=>weights[k])];
 const inserted=await db.query('INSERT INTO bito_matching_private.v2_weight_revisions(revision,previous_revision,restored_from,actor_id,reason,'+cols+') VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,'+groups.map((_,i)=>'$'+(i+6)+'::smallint').join(',')+') RETURNING revision::text',params);
 if(inserted.rows.length!==1||inserted.rows[0].revision!==id)throw Error('policy insertion unconfirmed');
 const saved=await db.query('UPDATE bito_matching_private.v2_weight_head SET revision=$2::uuid WHERE singleton AND revision=$1::uuid RETURNING revision::text',[prior.revision,id]);
 if(saved.rows.length!==1||saved.rows[0].revision!==id)throw Error('policy head changed');
 const readback=await readV2WeightHead(db);
 if(readback.revision!==id||readback.previous_revision!==prior.revision||readback.restored_from!==input.restoredFrom||!same(readback.weights,weights))throw Error('policy readback unconfirmed');
 return readback;
}
