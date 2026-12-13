import {z} from 'zod';
import {brokerageDossierChoices} from './brokerageDossierChoices';
import type {Deal} from '@/data/mock-data';
const id=z.string().uuid();
const relation=z.object({id,bedrijfsnaam:z.string(),contactpersoon:z.string().nullable(),soft_deleted_at:z.null()}).strict();
const object=z.object({id,objectnaam:z.string(),adres:z.string().nullable(),plaats:z.string().nullable(),is_archived:z.boolean(),soft_deleted_at:z.null()}).strict();
const deal=z.object({id,object_id:id,relatie_id:id,fase:z.string(),is_archived:z.boolean(),soft_deleted_at:z.null()}).strict();
export const brokerageDirectoryColumns={
 relaties:'id,bedrijfsnaam,contactpersoon,soft_deleted_at',
 objecten:'id,objectnaam,adres,plaats,is_archived,soft_deleted_at',
 deals:'id,object_id,relatie_id,fase,is_archived,soft_deleted_at'
} as const;
type Table=keyof typeof brokerageDirectoryColumns;
type Page={data:unknown;count:number|null};
export type BrokerageDirectoryReader=(table:Table,offset:number,limit:number,signal:AbortSignal)=>Promise<Page>;
const pageSize=500,maxRows=20000;
async function collect<T extends {id:string}>(table:Table,schema:z.ZodType<T>,read:BrokerageDirectoryReader,signal:AbortSignal):Promise<T[]>{
 const rows:T[]=[];let total:number|undefined;const seen=new Set<string>();
 do{
  if(signal.aborted)throw Error('Sessie gewijzigd');
  const result=await read(table,rows.length,pageSize,signal);
  if(signal.aborted)throw Error('Sessie gewijzigd');
  if(result.count===null||!Number.isSafeInteger(result.count)||result.count<0||result.count>maxRows||total!==undefined&&total!==result.count)throw Error('Onvolledige dossierlijst');
  total=result.count;
  const items=z.array(schema).max(pageSize).parse(result.data);
  if(items.length!==Math.min(pageSize,total-rows.length))throw Error('Onvolledige dossierlijst');
  for(const item of items){if(seen.has(item.id)||rows.length&&item.id<=rows[rows.length-1].id)throw Error('Onjuiste dossierlijst');seen.add(item.id);rows.push(item);}
 }while(rows.length<total!);
 return rows;
}
export async function loadBrokerageDirectory(read:BrokerageDirectoryReader,signal:AbortSignal){
 const [relations,objects,deals]=await Promise.all([collect('relaties',relation,read,signal),collect('objecten',object,read,signal),collect('deals',deal,read,signal)]);
 if(signal.aborted)throw Error('Sessie gewijzigd');
 const choices=brokerageDossierChoices(
  relations.map(r=>({id:r.id,bedrijfsnaam:r.bedrijfsnaam,contactpersoon:r.contactpersoon??''})),
  objects.map(o=>({id:o.id,titel:o.objectnaam,adres:o.adres??undefined,plaats:o.plaats??'',isArchived:o.is_archived})),
  deals.map(d=>({id:d.id,objectId:d.object_id,relatieId:d.relatie_id,fase:d.fase as Deal['fase'],isArchived:d.is_archived}))
 );
 // Exact comparison of the already validated, ordered RLS rows. Volatile only.
 return {...choices,sourceFingerprint:JSON.stringify([relations,objects,deals])};
}
