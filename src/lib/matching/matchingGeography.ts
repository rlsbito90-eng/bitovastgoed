// V85.2 candidate: alternative geographic search areas, not geocoding.
// Values must be verified IDs from a single versioned geographic register.
// A search area is AND across its selected levels; multiple areas are OR.
// No matching of ambiguous names, no inference from postal code or text.
export const geoLevels=['provincie','gemeente','plaats','stadsdeel','wijk','buurt'] as const;
export type GeoLevel=typeof geoLevels[number];
type Area=Readonly<Partial<Record<GeoLevel,string>>>;
type Location={register:string;confirmed:boolean;levels:Area};
type Search={register:string;confirmed:boolean;alternatives:readonly Area[]};
const code=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200&&v.trim()===v&&!v.includes('\0');
function validateArea(area:Area,allowEmpty:boolean){
 const entries=Object.entries(area);
 if((!allowEmpty&&!entries.length)||entries.some(([k,v])=>!geoLevels.includes(k as GeoLevel)||!code(v)))throw Error('invalid geographic codes');
}
export function assessGeography(search:Search,location:Location){
 if(!code(search.register)||!code(location.register)||typeof search.confirmed!=='boolean'||typeof location.confirmed!=='boolean'||
 !Array.isArray(search.alternatives)||search.alternatives.length>200)throw Error('invalid geographic source');
 validateArea(location.levels,true);
 for(const a of search.alternatives)validateArea(a,false);
 if(!search.confirmed||!location.confirmed||search.register!==location.register||!search.alternatives.length)
  return {status:'onbekend' as const,alternatives:[]};
 const alternatives=search.alternatives.map(area=>{
  const levels=geoLevels.filter(k=>area[k]!==undefined).map(level=>({level,
   status:location.levels[level]===undefined?'onbekend' as const:location.levels[level]===area[level]?'passend' as const:'afwijkend' as const}));
  return {levels,status:levels.some(l=>l.status==='afwijkend')?'afwijkend' as const:levels.every(l=>l.status==='passend')?'passend' as const:'onbekend' as const};
 });
 return {status:alternatives.some(a=>a.status==='passend')?'passend' as const:alternatives.every(a=>a.status==='afwijkend')?'afwijkend' as const:'onbekend' as const,alternatives};
}
