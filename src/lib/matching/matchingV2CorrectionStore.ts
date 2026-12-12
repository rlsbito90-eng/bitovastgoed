// Restricted transaction adapter, not exposed to HTTP. No role activation.
import type {RuntimeConnection} from './matchingRuntimeDatabase';
import {uuid} from './matchingSourceAdapter';
import {correctionKey,type V2Correction} from './matchingV2CorrectionOverlay';
const columns="id::text,previous_id::text,object_id::text,relation_id::text,profile_id::text,actor_id::text,policy_revision::text,source_revision,original_score,proposed_score,coverage,qualification,reason,to_char(recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS recorded_at";
const percent=(x:unknown)=>typeof x==='number'&&Number.isInteger(x)&&x>=0&&x<=100;
function decode(r:Record<string,unknown>):V2Correction{
 if(![r.id,r.object_id,r.relation_id,r.actor_id,r.policy_revision].every(uuid)||!(r.previous_id===null||uuid(r.previous_id))||!(r.profile_id===null||uuid(r.profile_id))||typeof r.source_revision!=='string'||!/^[a-f0-9]{64}$/.test(r.source_revision)||![r.original_score,r.proposed_score,r.coverage].every(percent)||r.original_score===r.proposed_score||typeof r.qualification!=='string'||!['passend','te_verifieren','afwijkend','onvoldoende'].includes(r.qualification)||typeof r.reason!=='string'||!r.reason.trim()||r.reason.length>1000||typeof r.recorded_at!=='string'||!Number.isFinite(Date.parse(r.recorded_at)))throw Error('invalid correction record');
 return r as unknown as V2Correction;
}
export async function readV2CorrectionHeads(db:RuntimeConnection,actor:string,objectId:string,allowed:ReadonlySet<string>){
 if(!uuid(actor)||!uuid(objectId))throw Error('invalid correction scope');
 const r=await db.query('SELECT '+columns+' FROM bito_matching_private.v2_score_corrections c WHERE actor_id=$1::uuid AND object_id=$2::uuid AND NOT EXISTS(SELECT 1 FROM bito_matching_private.v2_score_corrections n WHERE n.previous_id=c.id) LIMIT 50001',[actor,objectId]);
 if(r.rows.length>50000)throw Error('correction scope too large');
 const heads=new Map<string,V2Correction>();
 for(const raw of r.rows){const v=decode(raw),key=correctionKey(v.relation_id,v.profile_id);if(v.actor_id!==actor||v.object_id!==objectId||heads.has(key))throw Error('invalid correction head');if(allowed.has(key))heads.set(key,v);}
 return heads;
}
export async function appendV2Correction(db:RuntimeConnection,record:V2Correction,expected:string|null,allowed:ReadonlySet<string>){
 const v=decode(record),key=correctionKey(v.relation_id,v.profile_id);
 if(!allowed.has(key)||v.previous_id!==expected)throw Error('correction denied');
 const prior=await readV2CorrectionHeads(db,v.actor_id,v.object_id,allowed);
 if((prior.get(key)?.id??null)!==expected)throw Error('correction head changed');
 const params=[v.id,v.previous_id,v.object_id,v.relation_id,v.profile_id,v.actor_id,v.policy_revision,v.source_revision,v.original_score,v.proposed_score,v.coverage,v.qualification,v.reason,v.recorded_at];
 const r=await db.query('INSERT INTO bito_matching_private.v2_score_corrections(id,previous_id,object_id,relation_id,profile_id,actor_id,policy_revision,source_revision,original_score,proposed_score,coverage,qualification,reason,recorded_at) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::uuid,$7::uuid,$8,$9::smallint,$10::smallint,$11::smallint,$12,$13,$14::timestamptz) RETURNING '+columns,params);
 if(r.rows.length!==1||JSON.stringify(decode(r.rows[0]))!==JSON.stringify(v)){const saved=r.rows.length===1?decode(r.rows[0]):null;if(!saved||Object.keys(v).some(k=>saved[k as keyof V2Correction]!==v[k as keyof V2Correction]))throw Error('correction insert unconfirmed');}
 const after=await readV2CorrectionHeads(db,v.actor_id,v.object_id,allowed);
 if(after.get(key)?.id!==v.id)throw Error('correction readback unconfirmed');
 return after.get(key)!;
}
