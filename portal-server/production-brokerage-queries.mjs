// Exact installed private SQL facades. Dedicated CRM transports only.
export const BROKERAGE_SQL=Object.freeze({
 linked:'select bito_portal_private.review_brokerage_linked($1::uuid,$2::text,$3::uuid,$4::uuid,$5::uuid) as result',
 list:'select bito_portal_private.review_brokerage_list($1::uuid,$2::uuid,$3::uuid) as result',
 history:'select bito_portal_private.review_brokerage_history($1::uuid,$2::uuid,$3::uuid,$4::integer) as result',
 append:'select bito_portal_private.review_brokerage_append($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::integer,$7::text::jsonb) as result'
});
export const BROKERAGE_ROLES=Object.freeze({read:'bito_portal_brokerage_read',write:'bito_portal_brokerage_write'});
const deny=()=>{throw Error('Invalid commercial register production command');};
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const nullableId=x=>x===null||id(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...ks].sort().join(',');
const text=(v,n)=>typeof v==='string'&&v===v.trim()&&v.length>=1&&v.length<=n;
const nullableText=(v,n)=>v===null||text(v,n);
const keys=['status','basis_kind','basis_cents','basis_description','rate_bp','fixed_cents','bito_share_bp','partner_allocations','bid_id','deal_id','exact_terms','evidence_reference','change_reason'];
export function assertBrokerageProductionQuery(kind,statement,values){
 if(!Object.hasOwn(BROKERAGE_ROLES,kind)||!Array.isArray(values)||!id(values[0]))deny();
 if(kind==='read'){
  if(statement===BROKERAGE_SQL.list&&values.length===3&&id(values[1])&&nullableId(values[2]))return;
  if(statement===BROKERAGE_SQL.history&&values.length===4&&id(values[1])&&id(values[2])&&(values[3]===null||integer(values[3],1,2147483646)))return;
  if(statement===BROKERAGE_SQL.linked&&values.length===5&&['deal','bod','relatie'].includes(values[1])&&id(values[2])&&(values[1]==='relatie'?values[3]===null:id(values[3]))&&nullableId(values[4]))return;
  return deny();
 }
 if(statement!==BROKERAGE_SQL.append||values.length!==7||!id(values[1])||!nullableId(values[2])||!id(values[3])||!['koper','verkoper'].includes(values[4])||!integer(values[5],0,2147483645)||typeof values[6]!=='string'||Buffer.byteLength(values[6])>65536)deny();
 let p;try{p=JSON.parse(values[6]);}catch{deny();}
 // First internal release is draft/proposal only. Checked legal acceptance and
 // withdrawal need separately reviewed proof/termination semantics.
 if(!exact(p,keys)||!['concept','voorgesteld'].includes(p.status)||!['vraagprijs','bod','overeengekomen_koopsom','vast_bedrag','maatwerk'].includes(p.basis_kind)||!text(p.basis_description,1000)||!text(p.change_reason,1000)||!nullableText(p.exact_terms,12000)||p.evidence_reference!==null||!nullableId(p.bid_id)||!nullableId(p.deal_id)||!integer(p.bito_share_bp,0,10000)||!Array.isArray(p.partner_allocations)||p.partner_allocations.length>20)deny();
 if(values[2]===null?(values[5]!==0||p.status!=='concept'):values[5]===0)deny();
 if(p.status==='voorgesteld'&&p.exact_terms===null)deny();
 if(p.basis_kind==='vast_bedrag'?(p.rate_bp!==null||p.basis_cents!==null||!integer(p.fixed_cents,1,100000000000000)):(!integer(p.rate_bp,1,10000)||!integer(p.basis_cents,1,100000000000000)||p.fixed_cents!==null))deny();
 if(p.basis_kind==='bod'&&p.bid_id===null)deny();
 let total=p.bito_share_bp;const partners=new Set();
 for(const a of p.partner_allocations){if(!exact(a,['relationId','shareBp'])||!id(a.relationId)||a.relationId===values[3]||partners.has(a.relationId)||!integer(a.shareBp,1,10000))deny();partners.add(a.relationId);total+=a.shareBp;}
 if(total!==10000)deny();
}
