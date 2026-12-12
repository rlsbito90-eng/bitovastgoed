// V85.2 candidate. Map ONLY existing structured fields whose units and
// semantics are comparable. No production query, no migration, no inferred
// mandate, no free-text parsing. Explicit confirmation and importance must
// come from a future authorized source; legacy fields alone are not hard rules.
import {type Criterion} from './matchingCriteriaCatalog';
import {type Rule,type Fact} from './matchingCriteriaAssessment';
type Row=Readonly<Record<string,unknown>>;
type Certainty={confirmed:boolean;importance:'hard'|'voorkeur'|'geen_voorkeur'};
type Confirmation=Readonly<Partial<Record<Criterion,Certainty>>>;
type FactConfirmation=Readonly<Partial<Record<Criterion,boolean>>>;
const numeric=(v:unknown,min:number,max:number):number|undefined =>
 typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:undefined;
const code=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200&&v.trim()===v&&!v.includes('\0');
const codes=(v:unknown):string[]|undefined=>Array.isArray(v)&&v.length>0&&v.length<=200&&v.every(code)?[...new Set<string>(v)]:undefined;
const present=(v:unknown)=>v!==null&&v!==undefined;
export function projectExistingCriteria(object:Row,profile:Row,options:{
 relationId:string; profileId:string; objectId:string;
 rules:Confirmation; facts:FactConfirmation;
 // Trusted server identifies saved manual values; never enable for unreviewed extraction.
 recordedInput?:boolean;
 // Explicitly confirmed shared definition of the legacy surface field.
 areaBasisConfirmed?:boolean;
}){
 if(!code(options.objectId)||!code(options.relationId)||!code(options.profileId)||
 object.id!==options.objectId||profile.id!==options.profileId||profile.relatie_id!==options.relationId||profile.status!=='actief')
  throw Error('invalid assessment scope');
 if(object.soft_deleted_at!=null||object.is_archived===true)throw Error('unavailable object');
 const rules:Rule[]=[],facts:Fact[]=[],unmapped:{id:Criterion;reason:string}[]=[];
 const sources:{id:Criterion;objectFields:string[];profileFields:string[]}[]=[];
 const add=(id:Criterion,condition:Rule['condition'],fact:Fact,objectFields:string[],profileFields:string[])=>{
  const c=options.rules[id]??(options.recordedInput?{importance:'voorkeur' as const,confirmed:true}:undefined);
  rules.push(c?{id,importance:c.importance,confirmed:c.confirmed,...(c.importance==='geen_voorkeur'?{}:{condition})}:{id,importance:'onbekend',confirmed:false});
  facts.push({...fact,confirmed:(options.facts[id]??options.recordedInput)===true&&fact.value!==null});
  sources.push({id,objectFields,profileFields});
 };
 function range(id:Criterion,unit:string,loKey:string|null,hiKey:string|null,objKey:string,minAllowed:number,maxAllowed:number){
  const loRaw=loKey?profile[loKey]:undefined,hiRaw=hiKey?profile[hiKey]:undefined;
  if(!present(loRaw)&&!present(hiRaw))return;
  const min=numeric(loRaw,minAllowed,maxAllowed),max=numeric(hiRaw,minAllowed,maxAllowed);
  if((present(loRaw)&&min===undefined)||(present(hiRaw)&&max===undefined)||(min!==undefined&&max!==undefined&&min>max)){
   unmapped.push({id,reason:'ongeldige_bestaande_grenzen'});return;
  }
  add(id,{kind:'number',min,max,unit},{id,value:numeric(object[objKey],minAllowed,maxAllowed)??null,unit,confirmed:false},
   [objKey],[loKey,hiKey].filter((x):x is string=>x!==null));
 }
 function choice(id:Criterion,accepted:unknown,objKey:string,profileKey:string){
  if(!present(accepted)||(Array.isArray(accepted)&&accepted.length===0))return;
  const values=codes(accepted);
  if(!values){unmapped.push({id,reason:'ongeldige_codes'});return;}
  add(id,{kind:'choice',accepted:values},{id,value:code(object[objKey])?object[objKey]:null,confirmed:false},[objKey],[profileKey]);
 }
 // Do not mix legacy asset enum values with the newer property taxonomy.
 choice('vastgoedtype',profile.property_type_ids,'property_type_id','property_type_ids');
 range('bouwjaar','jaar','bouwjaar_min','bouwjaar_max','bouwjaar',1000,2200);
 range('koopsom','EUR','prijs_min','prijs_max','vraagprijs',0,1e12);
 range('leegstand','%',null,'leegstand_max_pct','leegstand_pct',0,100);
 if(present(profile.verhuur_voorkeur))choice('verhuurstatus',[profile.verhuur_voorkeur],'verhuurstatus','verhuur_voorkeur');
 if(present(profile.oppervlakte_min)||present(profile.oppervlakte_max)){
  if(options.areaBasisConfirmed===true)range('oppervlakte','m²','oppervlakte_min','oppervlakte_max','oppervlakte',0,1e9);
  else unmapped.push({id:'oppervlakte',reason:'oppervlaktebasis_niet_bevestigd'});
 }
 if(present(profile.energielabel_min))unmapped.push({id:'energielabel',reason:'geordende_labelvergelijking_nog_niet_aangesloten'});
 if(present(profile.walt_min))unmapped.push({id:'walt',reason:'contractberekening_nodig'});
 if(present(profile.rendementseis))unmapped.push({id:'bar',reason:'historische_rendementseis_geen_bevestigde_methode'});
 if(Array.isArray(profile.steden)&&profile.steden.length)unmapped.push({id:'plaats',reason:'geografische_codes_en_alternatieven_nodig'});
 if(Array.isArray(profile.regio)&&profile.regio.length)unmapped.push({id:'provincie',reason:'geografische_codes_en_alternatieven_nodig'});
 return {rules,facts,sources,unmapped,scope:{objectId:options.objectId,relationId:options.relationId,profileId:options.profileId}};
}
