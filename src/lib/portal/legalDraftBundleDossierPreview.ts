// Isolated internal preview adapter. No new route, persistence or legal authority.
// All values read here remain proposals, even if a CRM revision is marked akkoord.
// Never translate an indicative bid / asking price into an agreed fee basis.
import {z} from 'zod';
import {brokerageCommand,validateBrokerageResult,type BrokerageClient,type BrokerageSummary,type BrokerageRevision} from './brokerageRegisterContract';
import {roleDraftResult} from './brokerageRoleDraftContract';
import {brokerageRoundedShare} from './brokerageMoney';
import {makeLegalDraftPreview,operatorProfileSchema} from './legalDraftBundlePreview';
const id=z.string().uuid();
const selection=z.object({objectId:id,streamId:id,payerId:id,expectedRevision:z.number().int().positive(),side:z.enum(['koper','verkoper'])}).strict();
const roleName={koper:'kopersbemiddeling',verkoper:'verkopersbemiddeling'} as const;
const previewFields=z.object({transaction_scope:z.string(),buyer_work:z.string(),fee_basis:z.string(),payment:z.string()}).strict();
function same(a:BrokerageSummary,b:BrokerageRevision){
 return a.id===b.stream_id&&a.revision===b.revision&&a.status===b.status&&a.gross_cents===b.gross_cents&&a.bito_share_bp===b.bito_share_bp;
}
function equalSummary(a:BrokerageSummary,b:BrokerageSummary){
 return a.id===b.id&&a.object_id===b.object_id&&a.payer_id===b.payer_id&&a.payer_side===b.payer_side&&a.revision===b.revision&&a.status===b.status&&a.gross_cents===b.gross_cents&&a.bito_share_bp===b.bito_share_bp;
}
export async function readLegalPreviewCommercialSource(client:BrokerageClient,rawSelection:unknown,rawRole:unknown,signal:AbortSignal){
 const s=selection.parse(rawSelection),role=roleDraftResult.parse(rawRole);
 const check=()=>{if(signal.aborted)throw Error('preview_cancelled');};
 check();
 if(role.objectId!==s.objectId||role.revision<1||role.status!=='concept'||role.proposedSide!==s.side||!role.sellerId||(s.side==='verkoper'&&role.sellerId!==s.payerId)||(s.side==='koper'&&role.sellerId===s.payerId))throw Error('role_scope_mismatch');
 const list=brokerageCommand.parse({actie:'lezen',objectId:s.objectId,after:null});
 const pick=(raw:unknown)=>{
  const r=validateBrokerageResult(list,raw);
  if(r.actie!=='lezen')throw Error('wrong_list');
  // Do not infer uniqueness from an incomplete page.
  if(r.items.length===50)throw Error('incomplete_commercial_inventory');
  const relevant=r.items.filter(i=>i.status!=='ingetrokken');
  if(relevant.some(i=>i.payer_side!==s.side))throw Error('conflicting_commercial_side');
  const chosen=relevant.filter(i=>i.id===s.streamId&&i.payer_id===s.payerId&&i.revision===s.expectedRevision&&i.payer_side===s.side);
  if(chosen.length!==1||relevant.filter(i=>i.payer_id===s.payerId).length!==1)throw Error('commercial_source_mismatch');
  return chosen[0];
 };
 const first=pick(await client(list,signal));check();
 const hist=brokerageCommand.parse({actie:'historie',objectId:s.objectId,streamId:s.streamId,before:null});
 const history=validateBrokerageResult(hist,await client(hist,signal));check();
 if(history.actie!=='historie'||history.items.length===0||!same(first,history.items[0]))throw Error('commercial_history_mismatch');
 const row=history.items[0];
 if(row.rate_bp===null||row.basis_cents===null||row.fixed_cents!==null||row.basis_kind==='vast_bedrag'||row.basis_kind==='maatwerk')throw Error('unsupported_preview_fee_shape');
 if(brokerageRoundedShare(row.basis_cents,row.rate_bp)!==row.gross_cents)throw Error('commercial_fee_mismatch');
 const second=pick(await client(list,signal));check();
 if(!equalSummary(first,second))throw Error('commercial_source_changed');
 return Object.freeze({status:'proposal_only' as const,objectId:s.objectId,payerId:s.payerId,streamId:s.streamId,commercialRevision:s.expectedRevision,roleRevision:role.revision,sellerId:role.sellerId,side:s.side,brokerageRole:roleName[s.side],feeBp:row.rate_bp,forecastBasisKind:row.basis_kind,forecastBasisCents:row.basis_cents,forecastGrossCents:row.gross_cents,bidId:row.bid_id,dealId:row.deal_id});
}
/** Explicitly supplied terms, not copied from the forecast. Re-read sources
 * for each preview; not an atomic publication check or a verified agreement.
 * The buyer party and object identity remain attached as scope metadata.
 * A complete legal receipt requires the authoritative final identity fields.
 */
export async function makeBuyerFeeDossierPreview(input:{client:BrokerageClient;selection:unknown;role:unknown;draft:unknown;operator:unknown;terms:unknown;signal:AbortSignal}){
 const operator=operatorProfileSchema.parse(input.operator),terms=previewFields.parse(input.terms);
 const s=await readLegalPreviewCommercialSource(input.client,input.selection,input.role,input.signal);
 if(s.side!=='koper')throw Error('buyer_fee_role_required');
 const preview=makeLegalDraftPreview(input.draft,operator,{...terms,fee_bp:s.feeBp});
 if(preview.key!=='buyer_fee_nl')throw Error('wrong_fee_template');
 return Object.freeze({...preview,source:s,notice:'Conceptvoorbeeld; geen akkoord, factuur of vrijgave.'});
}
