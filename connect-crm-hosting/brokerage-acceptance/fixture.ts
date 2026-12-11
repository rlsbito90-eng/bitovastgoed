// In-memory, fictional acceptance only. Never imported by production runtime.
import {brokerageCommand,validateBrokerageResult,type BrokerageClient,type BrokeragePayload,type BrokerageRevision,type BrokerageSummary} from '@/lib/portal/brokerageRegisterContract';
import {brokerageRoundedShare} from '@/lib/portal/brokerageMoney';
export const fixtureId=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
export const demo={objectId:fixtureId(1),buyer:fixtureId(2),seller:fixtureId(3),partner:fixtureId(4),bid:fixtureId(5),deal:fixtureId(6),actor:fixtureId(7),price:2500000};
export const relations=[{id:demo.buyer,label:'FICTIEF · Koper BV'},{id:demo.seller,label:'FICTIEF · Verkoper BV'},{id:demo.partner,label:'FICTIEF · Samenwerkingspartner BV'}];
export const objects=[{id:demo.objectId,label:'FICTIEF · Testobject Diemen'}];
export const bids=[{id:demo.bid,label:'FICTIEF · Koper BV · € 2.500.000',relationId:demo.buyer,dealId:demo.deal,basisCents:250000000}];
export const deals=[{id:demo.deal,label:'FICTIEF · Koper BV · aankoop',relationId:demo.buyer}];
type Stream={summary:BrokerageSummary;history:BrokerageRevision[]};
export function createBrokerageFixture():BrokerageClient{
 const streams=new Map<string,Stream>();let counter=100;
 const denied=()=>{throw Error('Fictieve opdracht geweigerd');};
 return async(command,signal)=>{
  const c=brokerageCommand.parse(command);if(signal?.aborted)denied();
  if(c.objectId!==null&&c.objectId!==demo.objectId)denied();
  const sorted=[...streams.values()].sort((a,b)=>a.summary.id.localeCompare(b.summary.id));
  const result=(raw:unknown)=>validateBrokerageResult(c,raw);
  if(c.actie==='lezen')return result({actie:c.actie,objectId:c.objectId,items:sorted.filter(s=>!c.after||s.summary.id>c.after).slice(0,50).map(s=>s.summary)});
  if(c.actie==='historie'){
   const s=streams.get(c.streamId);if(!s)return denied();
   return result({actie:c.actie,objectId:c.objectId,streamId:c.streamId,items:s.history.filter(r=>!c.before||r.revision<c.before).slice(0,50)});
  }
  if(c.actie==='gekoppeld'){
   if(c.scope==='deal'&&c.targetId!==demo.deal||c.scope==='bod'&&c.targetId!==demo.bid||c.scope==='relatie'&&!relations.some(r=>r.id===c.targetId))return denied();
   return result({actie:c.actie,objectId:c.objectId,scope:c.scope,targetId:c.targetId,items:sorted.filter(s=>!c.after||s.summary.id>c.after).flatMap(s=>{
    const r=s.history[0],partner=r.partner_allocations.find(p=>p.relationId===c.targetId);
    if(c.scope==='deal'?r.deal_id!==c.targetId:c.scope==='bod'?r.bid_id!==c.targetId:s.summary.payer_id!==c.targetId&&!partner)return [];
    return [{...s.summary,bid_id:r.bid_id,deal_id:r.deal_id,partner_share_bp:c.scope==='relatie'?(partner?.shareBp??null):null}];
   }).slice(0,50)});
  }
  const p:BrokeragePayload=c.payload;
  if(!['concept','voorgesteld'].includes(p.status)||p.evidence_reference!==null||!relations.some(r=>r.id===c.payerId)||p.partner_allocations.some(a=>a.relationId===c.payerId||!relations.some(r=>r.id===a.relationId)))return denied();
  if(p.bid_id!==null&&(p.bid_id!==demo.bid||(c.side==='koper'&&c.payerId!==demo.buyer)||(p.basis_kind==='bod'&&p.basis_cents!==250000000)))return denied();
  if(p.deal_id!==null&&(p.deal_id!==demo.deal||(c.side==='koper'&&c.payerId!==demo.buyer)))return denied();
  const previous=c.streamId?streams.get(c.streamId):undefined;
  if(c.streamId&&!previous||previous&&(previous.summary.revision!==c.expectedRevision||previous.summary.payer_id!==c.payerId||previous.summary.payer_side!==c.side))return denied();
  if(!previous&&sorted.some(s=>s.summary.payer_id===c.payerId&&s.summary.payer_side===c.side))return denied();
  if(p.status==='voorgesteld'&&previous?.summary.status!=='concept')return denied();
  const streamId=previous?.summary.id??fixtureId(++counter),revision=c.expectedRevision+1;
  const gross=p.fixed_cents??brokerageRoundedShare(p.basis_cents!,p.rate_bp!);
  const summary:BrokerageSummary={id:streamId,object_id:demo.objectId,payer_id:c.payerId,payer_side:c.side,revision,status:p.status,gross_cents:gross,bito_share_bp:p.bito_share_bp};
  const item:BrokerageRevision={...p,stream_id:streamId,revision,gross_cents:gross,created_by:demo.actor,created_at:new Date().toISOString()};
  const response=result({actie:c.actie,objectId:c.objectId,streamId,revision});
  streams.set(streamId,{summary,history:[item,...(previous?.history??[])]});
  return response;
 };
}
