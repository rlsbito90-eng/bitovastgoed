// V85.8D candidate: combine verified supplemental facts, not a live provider.
import {projectTransactionCriteria} from './matchingTransactionCriteria.js';
import {assessGeography} from './matchingGeography.js';
import type {Rule,Fact} from './matchingCriteriaAssessment.js';
import type {Criterion} from './matchingCriteriaCatalog.js';
type Tx=Parameters<typeof projectTransactionCriteria>;
type Scope=Omit<Tx[0],'projectId'>;
type Geo=Parameters<typeof assessGeography>;
const legalIds=new Set<Criterion>(['eigendom','monument','erfpacht_afkoop','erfpacht_canon','erfpacht_resterend','vergunningstatus','planfunctie']);
export type SupplementalContext={scope:Scope;transaction?:{projectId:string|null;legal:Tx[1];seller:Tx[2];buyer:Tx[3];buyerRules:readonly Rule[]};geography?:{search:Geo[0];location:Geo[1];importance:'hard'|'voorkeur'}};
export function projectSupplementalSource(scope:Scope,context:SupplementalContext,asOf:string){
 const s=context.scope;
 if(s.objectId!==scope.objectId||s.relationId!==scope.relationId||s.profileId!==scope.profileId||s.sourceRevision!==scope.sourceRevision)throw Error('foreign supplemental source');
 const rules:Rule[]=[],facts:Fact[]=[],protectedCriteria:Criterion[]=['zoekgebied'];
 let geography:ReturnType<typeof assessGeography>|null=null;
 let transaction:ReturnType<typeof projectTransactionCriteria>['provenance']=[];
 if(context.transaction){
  const t=context.transaction;
  if(t.buyerRules.some(r=>!legalIds.has(r.id))||new Set(t.buyerRules.map(r=>r.id)).size!==t.buyerRules.length)throw Error('invalid legal buyer rules');
  const p=projectTransactionCriteria({...scope,projectId:t.projectId},t.legal,t.seller,t.buyer,asOf);
  rules.push(...t.buyerRules,...p.rules);facts.push(...p.facts);transaction=p.provenance;
  protectedCriteria.push(...p.rules.map(r=>r.id));
 }
 if(context.geography){
  const g=context.geography;
  if(g.importance!=='hard'&&g.importance!=='voorkeur')throw Error('invalid geography importance');
  geography=assessGeography(g.search,g.location);
  if(g.search.alternatives.length){
   rules.push(g.search.confirmed?{id:'zoekgebied',importance:g.importance,confirmed:true,condition:{kind:'choice',accepted:['passend']}}:{id:'zoekgebied',importance:'onbekend',confirmed:false});
   facts.push({id:'zoekgebied',value:geography.status==='onbekend'?null:geography.status,confirmed:geography.status!=='onbekend'});
  }
 }
 return {rules,facts,protectedCriteria,geography,transaction};
}
