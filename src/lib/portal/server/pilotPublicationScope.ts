// Additional production-only boundary around already allowlisted transports.
// Existing database authorization, identity, release and legal checks remain
// mandatory. Never authorize publication data from the pilot manifest alone.
import type {ExternalHttpDbs} from './connectExternalComposition';
import type {FreshHttpDb} from './connectStagingComposition';
import {V1_PAGE_SQL,V1_DETAIL_SQL,V1_MEDIA_SQL,V1_BROCHURE_SQL} from './versionedOfferHttp';
import {V1_ACTION_SQL} from './agreementHttp';
import {FRESH_TERMS_SQL} from './freshTermsPorts';
import {FRESH_OWN_RECEIPTS_SQL} from './freshHistoryPorts';
import {OWN_PILOT_PROOF_SQL} from './pilotRegistrationProofPorts';
import {OWN_PILOT_REFS_SQL} from './pilotRegistrationProofRefPorts';
import {registrationProofRefs} from '../../../../portal/pilotRegistrationProofRefs';
import {checkPilotRegistrationProof} from './pilotRegistrationProofPdf';
import {agreementRequest,lockedPage} from '../../../../portal/agreementContract';
import {activityPage} from '../../../../portal/activityContract';
import {objectTermsCommand,platformTermsCommand} from '../../../../portal/versionedTermsContract';
import {receiptRows} from '../../../../portal/receiptContract';
type Policy={allowsPublicationId:(id:unknown)=>boolean;allowsPublication:(id:unknown,revision:unknown)=>boolean};
const deny=()=>{throw Object.assign(Error('terms_not_available'),{code:'42501'});};
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const result=(rows:unknown[])=>{if(rows.length!==1||!record(rows[0])||!('result' in rows[0]))return deny();return rows[0].result;};
const command=(v:unknown)=>{if(typeof v!=='string')return deny();return JSON.parse(v);};
export function scopePilotPublication(dbs:ExternalHttpDbs,readPolicy:()=>Policy|null):ExternalHttpDbs{
 const active=()=>readPolicy()??deny();
 const allowed=(id:unknown,revision:unknown)=>active().allowsPublication(id,revision);
 const require=(id:unknown,rev:unknown)=>{if(!allowed(id,rev))deny();};
 const wrap=(port:'offer'|'action'|'terms'|'receipt',execute:(sql:string,values:Parameters<FreshHttpDb['query']>[1],run:()=>ReturnType<FreshHttpDb['query']>)=>ReturnType<FreshHttpDb['query']>):FreshHttpDb=>({
  async query(sql,values){
   active();const response=await execute(sql,values,()=>dbs[port].query(sql,values));active();return response;
  }
 });
 return {...dbs,
  offer:wrap('offer',async(sql,v,run)=>{
   if(sql===V1_PAGE_SQL){
    if(v[3]!==null)return {rows:[]}; // one approved publication, no cursor needed
    const {rows}=await run();
    if(rows.length>25||rows.some(r=>!record(r)||!record(r.item)))return deny();
    const matching=rows.filter(r=>record(r)&&record(r.item)&&allowed(r.item.id,r.item.revision));
    if(matching.length>1)return deny();
    return {rows:matching};
   }
   if(sql===V1_DETAIL_SQL){
    if(!active().allowsPublicationId(v[3]))return {rows:[]};
    const {rows}=await run(); // detail SQL returns the authoritative release revision
    if(rows.length===0||(rows.length===1&&record(rows[0])&&rows[0].item===null))return {rows:[]};
    if(rows.length!==1||!record(rows[0])||!record(rows[0].item))return deny();
    const item=rows[0].item;
    if(item.id!==v[3]||!allowed(item.id,item.revision))return {rows:[]};
    return {rows};
   }
   if(sql===V1_MEDIA_SQL||sql===V1_BROCHURE_SQL){require(v[3],v[4]);const r=await run();require(v[3],v[4]);return r;}
   return deny();
  }),
  action:wrap('action',async(sql,v,run)=>{
   if(sql!==V1_ACTION_SQL)return deny();
   const c=agreementRequest.parse(command(v[3]));
   if(c.actie==='afgeschermd'){
    if(c.cursor!==null)return {rows:[{result:{ok:true,items:[],nextCursor:null}}]};
    const p=lockedPage.parse(result((await run()).rows));
    const items=p.items.filter(i=>allowed(i.id,i.revision));if(items.length>1)return deny();
    return {rows:[{result:{ok:true,items,nextCursor:null}}]};
   }
   if(c.actie==='activiteiten'){
    // New pilot accounts have no prior activity. If that assumption is
    // violated, deny the mixed/unknown history rather than leak other scope
    // or expose a pagination cursor belonging to another publication.
    const p=activityPage.parse(result((await run()).rows));
    if(p.items.some(i=>!allowed(i.publicatieId,i.revision))||(p.nextCursor!==null&&!p.items.some(i=>i.referentie===p.nextCursor)))return deny();
    return {rows:[{result:p}]};
   }
   if(c.actie==='voorwaarden'||c.actie==='bevestigen')return deny();
   require(c.id,c.revision);const r=await run();require(c.id,c.revision);return r;
  }),
  terms:wrap('terms',async(sql,v,run)=>{
   if(sql!==FRESH_TERMS_SQL)return deny();
   if(v[3]==='platform'){platformTermsCommand.parse(command(v[4]));return run();}
   if(v[3]!=='object')return deny();
   const c=objectTermsCommand.parse(command(v[4]));require(c.id,c.revision);const r=await run();require(c.id,c.revision);return r;
  }),
  receipt:wrap('receipt',async(sql,v,run)=>{
   // Combined registration proofs contain only historical platform documents,
   // never object data. Validate the exact requested evidence or NDA binding.
   if(sql===OWN_PILOT_REFS_SQL){const refs=registrationProofRefs.parse(result((await run()).rows));if(refs.some(r=>r.ndaBewijs!==v[3]))return deny();return {rows:[{result:refs}]};}
   if(sql===OWN_PILOT_PROOF_SQL){const payload=result((await run()).rows);if(!record(payload)||Object.keys(payload).length!==2||!('proof' in payload)||!('documents' in payload))return deny();const checked=checkPilotRegistrationProof(payload.proof,payload.documents);if(checked.legal.bewijs!==v[3])return deny();return {rows:[{result:payload}]};}
   if(sql!==FRESH_OWN_RECEIPTS_SQL)return deny();
   const rows=receiptRows.parse(result((await run()).rows));
   // Platform receipts are not tied to a publication. Every object receipt
   // must have immutable context for the exact permitted release.
   if(rows.some(r=>r.soort!=='platform_nda'&&(!r.propositie||!allowed(r.propositie.publicatieId,r.propositie.revision))))return deny();
   return {rows:[{result:rows}]};
  })
 };
}
