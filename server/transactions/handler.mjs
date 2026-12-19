// Closed server core, deliberately outside any deployed API route.
// Host must verify the live session against the configured CRM project and
// current CRM permission before supplying actorId. No caller-supplied actor.
const ROOT='/api/crm/transacties/v1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHASES=new Set(['agreed','draft','sent','signed','closing','delivered','financially_closed']);
const ACTIONS=new Set(['verify_party','resolve_issue','confirm_condition']);
const SIGNING=new Set(['add_party','create_draft','set_draft_signer','remove_draft_signer','register_sent','review_authority','confirm_signature','confirm_contract','withdraw_contract','supersede_contract']);
const MAX_BODY=8192;
const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const id=v=>typeof v==='string'&&UUID.test(v);
const positiveRevision=v=>Number.isSafeInteger(v)&&v>=0;
const exactKeys=(v,keys)=>isRecord(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
class Invalid extends Error {}
function json(status,payload){
 return new Response(JSON.stringify(payload),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0',
  'Pragma':'no-cache','X-Content-Type-Options':'nosniff','Vary':'Authorization',
 }});
}
const failure=(status,code)=>json(status,{schema_version:1,error:code});
function listArgs(params){
 const allowed=new Set(['object_id','deal_id','phase','q','cursor','limit']);
 for(const [key] of params)if(!allowed.has(key)||params.getAll(key).length!==1)throw new Invalid();
 const getId=key=>{const v=params.get(key);if(v!==null&&!id(v))throw new Invalid();return v?.toLowerCase()??null;};
 const phase=params.get('phase');if(phase!==null&&!PHASES.has(phase))throw new Invalid();
 const q=params.get('q');if(q!==null&&(q.length>100||q.includes('\u0000')))throw new Invalid();
 const rawLimit=params.get('limit');if(rawLimit!==null&&!/^[1-9][0-9]?$/.test(rawLimit))throw new Invalid();
 const limit=rawLimit===null?25:Number(rawLimit);if(limit>50)throw new Invalid();
 return {objectId:getId('object_id'),dealId:getId('deal_id'),phase,search:q?.trim()||null,cursor:getId('cursor'),limit};
}
async function boundedJSON(request){
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new Invalid();
 const length=request.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY))throw new Invalid();
 const reader=request.body?.getReader();if(!reader)throw new Invalid();
 let bytes=0;const chunks=[];try{
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_BODY){await reader.cancel();throw new Invalid();}chunks.push(value);}
  const buffer=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.length;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer));
 }catch{throw new Invalid();}finally{reader.releaseLock();}
}
function boundedText(v,max){return typeof v==='string'&&Boolean(v.trim())&&v.length<=max&&!v.includes('\u0000');}
function validDate(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+'T00:00:00.000Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
}
const bidAmount=v=>typeof v==='string'&&/^[1-9][0-9]{0,13}$/.test(v)&&Number(v)<=90071992547409;
const acceptance=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(v)&&validDate(v.slice(0,10))&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=Date.now();
function startArgs(v){
 if(!exactKeys(v,['bid_id','deal_id','object_id','relation_id','amount','accepted_at','request_id','evidence'])||
 !['bid_id','deal_id','object_id','relation_id','request_id'].every(k=>id(v[k]))||!bidAmount(v.amount)||!acceptance(v.accepted_at)||!boundedText(v.evidence,1000))throw new Invalid();
 return {bidId:v.bid_id.toLowerCase(),dealId:v.deal_id.toLowerCase(),objectId:v.object_id.toLowerCase(),relationId:v.relation_id.toLowerCase(),amount:v.amount,acceptedAt:v.accepted_at,requestId:v.request_id.toLowerCase(),evidence:v.evidence};
}
function validStartList(v,dealId){
 if(!exactKeys(v,['schema_version','deal_id','items'])||v.schema_version!==1||v.deal_id!==dealId||!Array.isArray(v.items))return false;
 const seen=new Set();
 for(const x of v.items){
  if(!exactKeys(x,['bid_id','deal_id','object_id','relation_id','object_name','buyer_name','amount','accepted_at'])||x.deal_id!==dealId||!id(x.bid_id)||!id(x.object_id)||!id(x.relation_id)||!bidAmount(x.amount)||!acceptance(x.accepted_at)||typeof x.object_name!=='string'||typeof x.buyer_name!=='string'||seen.has(x.bid_id))return false;
  seen.add(x.bid_id);
 }
 return true;
}
function validStartReceipt(v,args){
 return exactKeys(v,['schema_version','transaction_id','request_id','outcome'])&&v.schema_version===1&&id(v.transaction_id)&&v.request_id===args.requestId&&['created','existing'].includes(v.outcome);
}
function commandArgs(value){
 if(!exactKeys(value,['revision','request_id','action','subject_id','occurred_at','evidence','data']))throw new Invalid();
 const {revision,request_id,action,subject_id,occurred_at,evidence,data}=value;
 if(!positiveRevision(revision)||!id(request_id)||!id(subject_id)||(!ACTIONS.has(action)&&!SIGNING.has(action))||
 typeof evidence!=='string'||!evidence.trim()||evidence.length>1000||evidence.includes('\u0000'))throw new Invalid();
 // Wire timestamps are canonical UTC with milliseconds. No assumed timezone.
 if(typeof occurred_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(occurred_at))throw new Invalid();
 const instant=new Date(occurred_at);if(!Number.isFinite(instant.getTime())||instant.toISOString()!==occurred_at||instant.getTime()>Date.now())throw new Invalid();
 if(action==='confirm_condition'){
  if(!exactKeys(data,['status'])||data.status!=='satisfied')throw new Invalid();
 }else if(action==='add_party'){
  if(!exactKeys(data,['role','legal_name','capacity'])||!['buyer','seller'].includes(data.role)||!['legal_entity','natural_person','unknown'].includes(data.capacity)||!boundedText(data.legal_name,250))throw new Invalid();
 }else if(action==='set_draft_signer'){
  if(!exactKeys(data,['contract_id','party_id','name','signing_order','required'])||!id(data.contract_id)||!id(data.party_id)||!boundedText(data.name,250)||!Number.isInteger(data.signing_order)||data.signing_order<1||data.signing_order>999||typeof data.required!=='boolean')throw new Invalid();
 }else if(action==='register_sent'){
  if(!(exactKeys(data,['method'])||exactKeys(data,['method','signature_deadline_date']))||!['manual','docusign','other'].includes(data.method))throw new Invalid();
  if(Object.hasOwn(data,'signature_deadline_date')&&!validDate(data.signature_deadline_date))throw new Invalid();
 }else if(action==='review_authority'){
  if(!exactKeys(data,['status'])||!['verified','rejected','not_applicable'].includes(data.status))throw new Invalid();
 }else if(!exactKeys(data,[]))throw new Invalid();
 return {revision,requestId:request_id.toLowerCase(),action,subjectId:subject_id.toLowerCase(),occurredAt:occurred_at,evidence,data};
}
function validList(value,args){
 if(!isRecord(value)||value.schema_version!==1||!Array.isArray(value.items)||value.items.length>args.limit||
 !(value.next_cursor===null||id(value.next_cursor)))return false;
 const seen=new Set();
 for(const x of value.items){
  if(!isRecord(x)||!id(x.transaction_id)||!id(x.object_id)||!id(x.deal_id)||!PHASES.has(x.phase)||
  (args.objectId&&x.object_id!==args.objectId)||(args.dealId&&x.deal_id!==args.dealId)||
  (args.phase&&x.phase!==args.phase)||seen.has(x.transaction_id))return false;
  seen.add(x.transaction_id);
 }
 return value.next_cursor===null||value.next_cursor===value.items.at(-1)?.transaction_id;
}
function validSnapshot(v,transactionId){
 return isRecord(v)&&v.schema_version===1&&v.transaction?.id===transactionId&&v.status?.transaction_id===transactionId&&
 id(v.transaction?.object_id)&&id(v.transaction?.deal_id)&&v.transaction.object_id===v.status?.object_id&&v.transaction.deal_id===v.status?.deal_id&&
 positiveRevision(v.transaction?.revision)&&v.transaction.revision===v.status?.revision&&typeof v.capabilities?.can_write==='boolean';
}
function validReceipt(v,transactionId,args){
 return exactKeys(v,['schema_version','transaction_id','request_id','revision'])&&v.schema_version===1&&v.transaction_id===transactionId&&
 v.request_id===args.requestId&&positiveRevision(v.revision)&&v.revision===args.revision+1;
}
// 'enabled' defaults to false. 'verifySession' and repository are required,
// intentionally not wired until production identity and database permissions are accepted.
export function createTransactionHandler({enabled=false,verifySession,repository}={}){
 return async function handle(request){
  if(!enabled)return failure(503,'unavailable');
  try{
   const url=new URL(request.url);const relative=url.pathname.slice(ROOT.length);
   if(!url.pathname.startsWith(ROOT+'/'))return failure(404,'not_found');
   const isList=relative==='/list';const isStart=relative==='/start';
   const match=relative.match(/^\/([0-9a-f-]{36})(\/command)?$/i);
   if(!isList&&!isStart&&(!match||!id(match[1])))return failure(404,'not_found');
   const isCommand=Boolean(match?.[2]);
   if(isStart?!['GET','POST'].includes(request.method):request.method!==(isCommand?'POST':'GET'))return failure(405,'method_not_allowed');
   if(!isList&&!isStart&&url.search)return failure(400,'invalid_request');
   const authorization=request.headers.get('authorization')??'';
   const bearer=authorization.match(/^Bearer ([A-Za-z0-9._~-]{1,8192})$/i);
   if(!bearer)return failure(401,'authentication_required');
   const principal=await verifySession(bearer[1]);
   if(!principal||!id(principal.actorId))return failure(401,'authentication_required');
   if(principal.crmAccess!==true)return failure(403,'forbidden');
   const actorId=principal.actorId.toLowerCase();
   if(isStart){
    if(principal.isAdmin!==true)return failure(403,'forbidden');
    if(request.method==='GET'){
     if([...url.searchParams.keys()].length!==1||!id(url.searchParams.get('deal_id')))return failure(400,'invalid_request');
     const dealId=url.searchParams.get('deal_id').toLowerCase();
     const result=await repository.startCandidates(actorId,dealId);
     return validStartList(result,dealId)?json(200,result):failure(503,'unavailable');
    }
    if(url.search)return failure(400,'invalid_request');
    const args=startArgs(await boundedJSON(request));
    const result=await repository.start(actorId,args);
    return validStartReceipt(result,args)?json(200,result):failure(503,'unavailable');
   }
   if(isList){
    const args=listArgs(url.searchParams);const result=await repository.list(actorId,args);
    return validList(result,args)?json(200,result):failure(503,'unavailable');
   }
   const transactionId=match[1].toLowerCase();
   if(isCommand){
    const args=commandArgs(await boundedJSON(request));
    const result=SIGNING.has(args.action)?await repository.signing(actorId,transactionId,args):await repository.command(actorId,transactionId,args);
    return validReceipt(result,transactionId,args)?json(200,result):failure(503,'unavailable');
   }
   const result=await repository.snapshot(actorId,transactionId);
   return validSnapshot(result,transactionId)?json(200,result):failure(503,'unavailable');
  }catch(err){
   if(err instanceof Invalid||['22023','22P02','22007','22008'].includes(err?.code))return failure(400,'invalid_request');
   if(err?.code==='42501')return failure(403,'forbidden');
   if(['40001','23505'].includes(err?.code)||['invalid signature state','preceding required signer not confirmed','required signatures not confirmed','required party signer missing','current agreement exists','sent signer roster is frozen','invalid dispatch','signer identity mismatch','signed contract requires separate legal review','invalid authority review','active agreement parties are frozen'].includes(err?.message)||err?.message==='stale or inactive transaction'||err?.message==='request reuse'||err?.message==='condition not confirmable'||err?.message==='issue not resolvable'||err?.message==='party mismatch')return failure(409,'state_conflict');
   // No raw SQL errors, tokens, evidence or payloads in logs or responses.
   return failure(503,'unavailable');
  }
 };
}
