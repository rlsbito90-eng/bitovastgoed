// V85.8B: exact supplemental projection from existing CRM columns.
// Only a trusted, authorized coherent source may populate this envelope.
// This module neither queries the database nor confirms any fact itself.
import {projectExistingCriteria} from './matchingExistingFields.js';
import type {Rule,Fact} from './matchingCriteriaAssessment.js';
type Options=Parameters<typeof projectExistingCriteria>[2];
export const objectColumns=['id','bouwjaar','oppervlakte','oppervlakte_gbo','oppervlakte_bvo','oppervlakte_vvo','energielabel_v2','verhuurstatus','leegstand_pct'] as const;
export const profileColumns=['id','relatie_id','status','bouwjaar_min','bouwjaar_max','oppervlakte_min','oppervlakte_max','energielabel_min','verhuur_voorkeur','leegstand_max_pct','walt_min'] as const;
const energy=['A++++','A+++','A++','A+','A','B','C','D','E','F','G'] as const;
const rental=['verhuurd','leeg','gedeeltelijk'] as const;
type Num=number|null;
type Label=typeof energy[number]|'onbekend'|null;
type Rental=typeof rental[number]|null;
export type ExistingExtension={
 object:{id:string;bouwjaar:Num;oppervlakte:Num;oppervlakte_gbo:Num;oppervlakte_bvo:Num;oppervlakte_vvo:Num;energielabel_v2:Label;verhuurstatus:Rental;leegstand_pct:Num};
 profile:{id:string;relatie_id:string;status:'actief';bouwjaar_min:Num;bouwjaar_max:Num;oppervlakte_min:Num;oppervlakte_max:Num;energielabel_min:Label;verhuur_voorkeur:Rental;leegstand_max_pct:Num;walt_min:Num};
 // Explicitly documented meaning of the existing profile surface bounds.
 areaBasis:'gbo'|'bvo'|'vvo'|'legacy_confirmed'|null;
};
const exact=(v:unknown,keys:readonly string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const number=(v:unknown,lo:number,hi:number)=>v===null||typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const label=(v:unknown)=>v===null||v==='onbekend'||(energy as readonly unknown[]).includes(v);
const rent=(v:unknown)=>v===null||(rental as readonly unknown[]).includes(v);
export function projectExtendedExistingFields(baseObject:Readonly<Record<string,unknown>>,baseProfile:Readonly<Record<string,unknown>>,options:Options,extra:ExistingExtension){
 if(!exact(extra,['object','profile','areaBasis'])||!exact(extra.object,objectColumns)||!exact(extra.profile,profileColumns))throw Error('incomplete extended source');
 const o=extra.object,p=extra.profile;
 if(o.id!==options.objectId||p.id!==options.profileId||p.relatie_id!==options.relationId||p.status!=='actief'||
 baseObject.id!==o.id||baseProfile.id!==p.id||baseProfile.relatie_id!==p.relatie_id||baseProfile.status!==p.status)throw Error('foreign extended source');
 if(![null,'gbo','bvo','vvo','legacy_confirmed'].includes(extra.areaBasis))throw Error('invalid area basis');
 if(![o.bouwjaar,p.bouwjaar_min,p.bouwjaar_max].every(v=>number(v,1000,2200)&&(v===null||Number.isInteger(v)))||
 ![o.oppervlakte,o.oppervlakte_gbo,o.oppervlakte_bvo,o.oppervlakte_vvo,p.oppervlakte_min,p.oppervlakte_max].every(v=>number(v,0,1e9))||
 ![o.leegstand_pct,p.leegstand_max_pct].every(v=>number(v,0,100))||!number(p.walt_min,0,1000)||
 !label(o.energielabel_v2)||!label(p.energielabel_min)||!rent(o.verhuurstatus)||!rent(p.verhuur_voorkeur))throw Error('invalid extended source value');
 // The accepted R2 source also contains vacancy. Do not mix versions.
 if(Object.prototype.hasOwnProperty.call(baseObject,'leegstand_pct')&&(baseObject.leegstand_pct??null)!==o.leegstand_pct)throw Error('inconsistent vacancy source');
 const area=extra.areaBasis==='gbo'?o.oppervlakte_gbo:extra.areaBasis==='bvo'?o.oppervlakte_bvo:extra.areaBasis==='vvo'?o.oppervlakte_vvo:extra.areaBasis==='legacy_confirmed'?o.oppervlakte:null;
 const result=projectExistingCriteria({...baseObject,...o,oppervlakte:area},{...baseProfile,...p,energielabel_min:null},
  {...options,areaBasisConfirmed:extra.areaBasis!==null});
 const rules:Rule[]=[...result.rules],facts:Fact[]=[...result.facts];
 if(p.energielabel_min!==null&&p.energielabel_min!=='onbekend'){
  const c=options.rules.energielabel??(options.recordedInput?{importance:'voorkeur' as const,confirmed:true}:undefined);
  const accepted=energy.slice(0,energy.indexOf(p.energielabel_min)+1);
  rules.push(c?{id:'energielabel',importance:c.importance,confirmed:c.confirmed,...(c.importance==='geen_voorkeur'?{}:{condition:{kind:'choice' as const,accepted}})}:{id:'energielabel',importance:'onbekend',confirmed:false});
  const value=o.energielabel_v2==='onbekend'?null:o.energielabel_v2;
  facts.push({id:'energielabel',value,confirmed:(options.facts.energielabel??options.recordedInput)===true&&value!==null});
  result.sources.push({id:'energielabel',objectFields:['energielabel_v2'],profileFields:['energielabel_min']});
 }
 // Surface source metadata must identify the actual selected column.
 const surface=result.sources.find(s=>s.id==='oppervlakte');
 if(surface)surface.objectFields=[extra.areaBasis==='legacy_confirmed'?'oppervlakte':'oppervlakte_'+extra.areaBasis];
 return {...result,rules,facts,areaBasis:extra.areaBasis};
}

// Parameterized read for a future server-side caller on its already
// authenticated CRM transaction (same source snapshot and effective RLS).
// Never run as an owner/service-role shortcut. No permissions are granted here.
// Identifiers are fixed constants, not client-supplied SQL.
export const extendedExistingSql=
 'SELECT (SELECT to_jsonb(x) FROM (SELECT '+objectColumns.map(c=>'o.'+c).join(',')+
 ') x) AS object, (SELECT to_jsonb(x) FROM (SELECT '+profileColumns.map(c=>'p.'+c).join(',')+
 ') x) AS profile FROM public.objecten o CROSS JOIN public.zoekprofielen p '+
 'JOIN public.relaties r ON r.id=p.relatie_id WHERE o.id=$1::uuid AND r.id=$2::uuid AND p.id=$3::uuid '+
 "AND o.soft_deleted_at IS NULL AND o.is_archived IS NOT TRUE AND r.soft_deleted_at IS NULL AND p.status='actief'";
export interface AuthorizedExtendedReader {
 query(sql:string,params:readonly string[]):Promise<readonly {object:ExistingExtension['object'];profile:ExistingExtension['profile']}[]>;
}
export async function readExtendedExistingFields(reader:AuthorizedExtendedReader,scope:{objectId:string;relationId:string;profileId:string},areaBasis:ExistingExtension['areaBasis']):Promise<ExistingExtension>{
 const ids=[scope.objectId,scope.relationId,scope.profileId];
 if(!ids.every(v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)))throw Error('invalid source scope');
 const rows=await reader.query(extendedExistingSql,ids);
 if(rows.length!==1||!exact(rows[0],['object','profile'])||rows[0].object?.id!==scope.objectId||
 rows[0].profile?.id!==scope.profileId||rows[0].profile.relatie_id!==scope.relationId||rows[0].profile.status!=='actief')throw Error('extended source unavailable');
 return structuredClone({...rows[0],areaBasis});
}
