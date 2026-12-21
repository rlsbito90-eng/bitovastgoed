import {scopeForLane,type Projection} from './commercialPipelineV2';
const objectOptions:Record<string,string[]>={intake:['lead','gekwalificeerd','in_voorbereiding'],matching:['in_verkoop','kandidaten_benaderd'],information:['nda_dataroom'],indication_viewing:['bezichtigingen'],bidding:['biedingen_ontvangen','onderhandeling']};
const candidateOptions:Record<string,string[]>={match:['match_gevonden'],contacted:['teaser_verstuurd'],information:['interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld'],indication:['indicatieve_bieding'],viewing:['bezichtiging_gepland','bezichtiging_geweest'],bidding:['onderhandeling']};
/** No generic move into or out of transaction milestones. No grouped lane becomes an invented status. */
export function moveOptions(kind:'object'|'candidate',current:Projection,target:string){
 if(scopeForLane(current.lane)!=='active'||scopeForLane(target)!=='active'||target===current.lane)return [];
 const options=kind==='object'?objectOptions:candidateOptions;
 if(!Object.prototype.hasOwnProperty.call(options,current.lane)||!Object.prototype.hasOwnProperty.call(options,target))return [];
 // A mapped display lane alone does not establish a safe source status.
 const indicativeObject=kind==='object'&&current.lane==='indication_viewing'&&current.legacy==='biedingen_ontvangen';
 if(!current.legacy||(!(options[current.lane]??[]).includes(current.legacy)&&!indicativeObject))return [];
 // A formal-bid lane cannot be reached by an ambiguous received-indication step;
 // the server separately checks evidence for actual negotiation.
 return (options[target]??[]).filter(s=>s!==current.legacy&&!(kind==='object'&&target==='bidding'&&s==='biedingen_ontvangen'));
}
