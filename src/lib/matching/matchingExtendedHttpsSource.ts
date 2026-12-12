// Server-only V2 projection. Validate the entire envelope before using any data.
// Existing R2 authorization and source validation remain mandatory.
import {decodeMatchingSource,uuid} from './matchingSourceAdapter';
const objectFields=['id','bouwjaar','oppervlakte','oppervlakte_gbo','oppervlakte_bvo','oppervlakte_vvo','energielabel_v2','verhuurstatus','leegstand_pct'] as const;
const profileFields=['id','relatie_id','status','bouwjaar_min','bouwjaar_max','oppervlakte_min','oppervlakte_max','energielabel_min','verhuur_voorkeur','leegstand_max_pct','walt_min'] as const;
type Row=Record<string,unknown>;
const exact=(v:unknown,keys:readonly string[]):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const number=(v:unknown,min:number,max:number,integer=false)=>v===null||typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max&&(!integer||Number.isInteger(v));
const energy=['A++++','A+++','A++','A+','A','B','C','D','E','F','G','onbekend'];
const rental=['verhuurd','leeg','gedeeltelijk'];
const member=(v:unknown,values:string[])=>v===null||typeof v==='string'&&values.includes(v);
const invalid=()=>new Error('Invalid extended matching source');
export function decodeExtendedMatchingSource(raw:unknown,objectId:string){
 if(!exact(raw,['schema','base','object_extra','profile_extra','area_basis','criteria_confirmation'])||
 raw.schema!=='bito-matching-extended-source-v2'||raw.area_basis!==null||raw.criteria_confirmation!==null)throw invalid();
 const base=decodeMatchingSource(raw.base,objectId);
 const o=raw.object_extra;
 if(!exact(o,objectFields)||o.id!==objectId||!number(o.bouwjaar,1000,2200,true)||
 !['oppervlakte','oppervlakte_gbo','oppervlakte_bvo','oppervlakte_vvo'].every(k=>number(o[k],0,1e9))||
 !member(o.energielabel_v2,energy)||!member(o.verhuurstatus,rental)||!number(o.leegstand_pct,0,100)||
 o.leegstand_pct!==(base.input.object.leegstandPct??null))throw invalid();
 const profiles=raw.profile_extra;
 const baseProfiles=(raw.base as {profiles:Row[]}).profiles;
 if(!Array.isArray(profiles)||profiles.length!==baseProfiles.length)throw invalid();
 const map=new Map<string,Row>();
 for(let i=0;i<profiles.length;i++){
  const p=profiles[i],b=baseProfiles[i];
  if(!exact(p,profileFields)||!uuid(p.id)||p.id!==b.id||p.relatie_id!==b.relatie_id||p.status!==b.status||map.has(p.id)||
   !['bouwjaar_min','bouwjaar_max'].every(k=>number(p[k],1000,2200,true))||
   !['oppervlakte_min','oppervlakte_max'].every(k=>number(p[k],0,1e9))||
   !number(p.leegstand_max_pct,0,100)||!number(p.walt_min,0,1000)||
   !member(p.energielabel_min,energy)||!member(p.verhuur_voorkeur,rental))throw invalid();
  map.set(p.id,p);
 }
 return {source:base,object:o,profiles:map};
}
type Status='aansluiting'|'afwijking'|'onbekend'|'niet_ingevuld';
export type SupplementalComparison={id:string;status:Status};
export function compareRecordedSupplemental(object:Row,profile:Row|undefined):SupplementalComparison[]{
 if(!profile)return [];
 const range=(value:unknown,min:unknown,max:unknown):Status=>{
  if(min===null&&max===null)return 'niet_ingevuld';
  if(typeof value!=='number'||typeof min==='number'&&typeof max==='number'&&min>max)return 'onbekend';
  return (typeof min==='number'&&value<min||typeof max==='number'&&value>max)?'afwijking':'aansluiting';
 };
 const label=profile.energielabel_min,actual=object.energielabel_v2;
 const energyStatus:Status=label===null?'niet_ingevuld':label==='onbekend'||actual===null||actual==='onbekend'?'onbekend':energy.indexOf(String(actual))<=energy.indexOf(String(label))?'aansluiting':'afwijking';
 const rentStatus:Status=profile.verhuur_voorkeur===null?'niet_ingevuld':object.verhuurstatus===null?'onbekend':object.verhuurstatus===profile.verhuur_voorkeur?'aansluiting':'afwijking';
 return [
  {id:'bouwjaar',status:range(object.bouwjaar,profile.bouwjaar_min,profile.bouwjaar_max)},
  {id:'energielabel',status:energyStatus},
  {id:'verhuurstatus',status:rentStatus},
  {id:'leegstand',status:range(object.leegstand_pct,null,profile.leegstand_max_pct)},
  {id:'oppervlakte',status:profile.oppervlakte_min===null&&profile.oppervlakte_max===null?'niet_ingevuld':'onbekend'},
  {id:'walt',status:profile.walt_min===null?'niet_ingevuld':'onbekend'}
 ];
}
