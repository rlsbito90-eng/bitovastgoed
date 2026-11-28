import type {BeslotenPropositie} from '../src/lib/portal/server/aanbodWorkflow';
import type {AanbodPage} from './AanbodOverzicht';

export interface AanbodClient{
 lijst(cursor:string|null):Promise<AanbodPage>;
 detail(id:string):Promise<BeslotenPropositie|null>;
}
function record(v:unknown):v is Record<string,unknown>{return Boolean(v)&&typeof v==='object'&&!Array.isArray(v);}
const string=(v:unknown):v is string=>typeof v==='string';
const optionalString=(v:unknown):v is string|null=>v===null||string(v);
const number=(v:unknown):v is number|null=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0);
function project(v:unknown):BeslotenPropositie{
 if(!record(v)||!string(v.id)||!v.id||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<0||
 !string(v.titel)||!string(v.regio)||!string(v.vastgoedtype)||!string(v.samenvatting)||
 !number(v.vraagprijs)||!number(v.jaarhuur)||!number(v.oppervlakte)||!optionalString(v.verhuursituatie)||!optionalString(v.strategie))throw new Error('Ongeldig aanbod');
 return {id:v.id,revision:v.revision,titel:v.titel,regio:v.regio,vastgoedtype:v.vastgoedtype,samenvatting:v.samenvatting,vraagprijs:v.vraagprijs,jaarhuur:v.jaarhuur,oppervlakte:v.oppervlakte,verhuursituatie:v.verhuursituatie,strategie:v.strategie};
}
/** Same-origin endpoints, no persistent cache, token resolved for each request. */
export function maakAanbodClient(token:()=>Promise<string|null>):AanbodClient{
 async function post(path:string){
  const t=await token();if(!t)throw new Error('Geen sessie');
  return fetch(path,{method:'POST',headers:{Authorization:'Bearer '+t,Accept:'application/json'},cache:'no-store',credentials:'omit',redirect:'error'});
 }
 return {
  async lijst(cursor){
   const r=await post('/api/portal/aanbod'+(cursor?'?cursor='+encodeURIComponent(cursor):''));
   if(!r.ok)throw new Error('Aanbod niet beschikbaar');
   const v:unknown=await r.json();if(!record(v)||v.ok!==true||!Array.isArray(v.items)||v.items.length>24||
     !(v.nextCursor===null||(typeof v.nextCursor==='string'&&v.nextCursor.length<=512)))throw new Error('Ongeldig aanbod');
   return {items:v.items.map(project),nextCursor:v.nextCursor as string|null};
  },
  async detail(id){
   const r=await post('/api/portal/aanbod/detail?id='+encodeURIComponent(id));
   if(r.status===404)return null;
   if(!r.ok)throw new Error('Propositie niet beschikbaar');
   const v:unknown=await r.json();if(!record(v)||v.ok!==true)throw new Error('Ongeldig aanbod');
   const item=project(v.item);if(item.id!==id)throw new Error('Ongeldige propositie');
   return item;
  },
 };
}
