// V84.3E adapter from one authorized SQL snapshot to the existing web engine.
import {matchingSourceFields} from './matchingSourceFields';
import {objectFromDb,relatieFromDb,zoekprofielFromDb,contactpersoonFromDb} from './matchingSourceMappers';
import type {ObjectCandidateReadInput} from './objectCandidateReadModel';
import type {Rendementscriterium} from '@/hooks/useRelatieMatchingData';
import type {Risicovoorkeur} from '@/lib/relaties/risicovoorkeuren';
export const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
type Row=Record<string,any>;
const limits={object:1,relations:50000,profiles:100000,contacts:150000,criteria:150000,risks:150000,decisions:50000,linked:50000} as const;
type Table=keyof typeof limits;
const tables=Object.keys(limits) as Table[];
const exact=(value:unknown,keys:readonly string[]):value is Row=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(value,k));
const numberFields=new Set(['bruto_aanvangsrendement','netto_aanvangsrendement','geo_lat','geo_lon','huurinkomsten','leegstand_pct','vraagprijs','budget_min','budget_max','zoek_radius_lat','zoek_radius_lon','zoek_radius_waarde','prijs_min','prijs_max','percentage']);
const arrayFields=new Set(['deal_type_ids','property_subtype_ids','property_type_ids','property_subtype_ids_v2','asset_classes','commercial_roles','gewenste_situatie','regio','zoek_gemeenten','zoek_plaatsen','steden','type_vastgoed']);
const booleanFields=new Set(['is_archived','is_portefeuille','transformatiepotentie','methode_bevestigd','bevestigd']);
const invalid=()=>new Error('Invalid or incomplete matching source');
function valueOK(table:Table,key:string,value:unknown):boolean {
  if(value===null)return true;
  if(numberFields.has(key))return typeof value==='number'&&Number.isFinite(value);
  if(booleanFields.has(key))return typeof value==='boolean';
  if(arrayFields.has(key)&&!(table==='object'&&key==='type_vastgoed'))return Array.isArray(value)&&value.every(v=>typeof v==='string');
  if(key==='id'||key.endsWith('_id'))return uuid(value);
  return typeof value==='string'&&!value.includes('\0');
}
function rows(raw:Row,table:Table):Row[]{
 const data=raw[table], count=raw.counts[table];
 if(!Array.isArray(data)||!Number.isSafeInteger(count)||count!==data.length||count>limits[table]||
    new Set(data.map(r=>r?.id)).size!==data.length||
    data.some(r=>!exact(r,matchingSourceFields[table])||!uuid(r.id)||Object.entries(r).some(([k,v])=>!valueOK(table,k,v))))throw invalid();
 return data;
}
function group<T extends {relatieId:string}>(values:T[]):Map<string,T[]> {
 const result=new Map<string,T[]>();
 for(const v of values){const list=result.get(v.relatieId)??[];list.push(v);result.set(v.relatieId,list);}
 return result;
}
const oneOf=(x:unknown,values:string[])=>typeof x==='string'&&values.includes(x);
export function decodeMatchingSource(raw:unknown,objectId:string) {
 if(!uuid(objectId)||!exact(raw,['schema','actor','object_id','complete','counts',...tables])||
    raw.schema!=='bito-matching-source-v1'||!uuid(raw.actor)||raw.object_id!==objectId||raw.complete!==true||!exact(raw.counts,tables))throw invalid();
 const data=Object.fromEntries(tables.map(t=>[t,rows(raw,t)])) as Record<Table,Row[]>;
 if(data.object.length!==1||data.object[0].id!==objectId||data.object[0].soft_deleted_at!==null||typeof data.object[0].status!=='string')throw invalid();
 const known=new Set(data.relations.map(r=>r.id));
 const owners=new Map(data.profiles.map(p=>[p.id,p.relatie_id]));
 if(data.relations.some(r=>r.soft_deleted_at!==null)||
    ['profiles','contacts','criteria','risks','decisions'].some(t=>data[t as Table].some(r=>!known.has(r.relatie_id)))||
    data.linked.some(r=>r.object_id!==objectId||r.soft_deleted_at!==null||!uuid(r.relatie_id)||typeof r.pipeline_fase!=='string')||
    new Set(data.linked.map(r=>r.relatie_id)).size!==data.linked.length||
    data.profiles.some(r=>!oneOf(r.status,['actief','gepauzeerd','pauze','gearchiveerd']))||
    data.criteria.some(r=>r.status!=='actief'||typeof r.methode_bevestigd!=='boolean'||typeof r.percentage!=='number'||r.percentage<0||r.percentage>1000||
      !oneOf(r.strategie,['belegging','ontwikkeling','transformatie','handel','overig','onbekend'])||
      !oneOf(r.methode,['bar','nar','factor','gdv_marge','projectkosten','eigen_vermogen','irr','netto_onbekend','overig','onbekend'])||
      !oneOf(r.criterium_type,['minimum','maximum','doel','gemiddeld','historisch'])||
      (r.zoekprofiel_id!==null&&owners.get(r.zoekprofiel_id)!==r.relatie_id))||
    data.risks.some(r=>typeof r.bevestigd!=='boolean'||!oneOf(r.bereidheid,['accepteert','onder_voorwaarden','sluit_uit'])||
      !oneOf(r.risicotype,['leegstand','renovatie','huurachterstand','vergunning','transformatie','korte_huur','verduurzaming']))||
    data.decisions.some(r=>r.object_id!==objectId||!oneOf(r.status,['interessant','afgewezen']))||
    new Set(data.decisions.map(r=>r.relatie_id)).size!==data.decisions.length)throw invalid();
 const contacts=data.contacts.map(contactpersoonFromDb), byContact=group(contacts);
 const risks:Risicovoorkeur[]=data.risks.map(r=>({
   id:r.id,relatieId:r.relatie_id,risicotype:r.risicotype,bereidheid:r.bereidheid,bevestigd:r.bevestigd===true,
   bron:r.bron??null,bronDatum:r.bron_datum??null,toelichting:r.toelichting??null,updatedAt:r.updated_at??null
 }));
 const byRisk=group(risks);
 const relaties=data.relations.map(relatieFromDb).map(r=>{
   const c=byContact.get(r.id)??[];
   return {...r,risicovoorkeuren:byRisk.get(r.id)??[],contactpersoonNamen:c.map(x=>x.naam).filter(Boolean),
     contactEmails:c.map(x=>x.email).filter((e):e is string=>!!e)};
 });
 const criteria:Rendementscriterium[]=data.criteria.map(r=>({
   id:r.id,relatieId:r.relatie_id,zoekprofielId:r.zoekprofiel_id??null,strategie:r.strategie,methode:r.methode,percentage:Number(r.percentage),
   criteriumType:r.criterium_type,methodeBevestigd:!!r.methode_bevestigd,status:r.status,toelichting:r.toelichting??null,bron:r.bron??null,bronDatum:r.bron_datum??null
 }));
 const besluiten:ObjectCandidateReadInput['besluiten']=Object.fromEntries(data.decisions.map(r=>[r.relatie_id,{status:r.status,redenCode:r.reden_code??null}]));
 const input:ObjectCandidateReadInput={object:objectFromDb(data.object[0]),relaties,zoekprofielen:data.profiles.map(zoekprofielFromDb),
   reedsGekoppeld:new Set(data.linked.map(r=>r.relatie_id)),besluiten};
 const names=new Map(relaties.map(r=>[r.id,r.bedrijfsnaam?.trim()||r.contactpersoon?.trim()||(byContact.get(r.id)??[]).find(c=>c.naam.trim())?.naam||'Relatie zonder naam']));
 return {actor:raw.actor as string,input,criteria:group(criteria),names,contacts,
   activeLinked:data.linked.filter(r=>!['afgevallen','afgerond'].includes(r.pipeline_fase)).map(r=>r.relatie_id as string),complete:true};
}
// Stable SHA-256 across object key ordering. Array order is part of the revision;
// the SQL query emits deterministic arrays. No credentials enter the hash.
function canonical(x:any):string {
 if(x===null||typeof x!=='object')return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
 return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
}
export async function sourceRevision(raw:unknown):Promise<string>{
 const bytes=new TextEncoder().encode(canonical(raw));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}
