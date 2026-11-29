import {z} from 'zod';
import type {ObjectFoto,ObjectDocument} from '@/data/mock-data';

const id=z.string().uuid();
export const mediaSelectieItemSchema=z.object({
 bron:z.enum(['foto','document']),bronId:id,type:z.enum(['foto','plattegrond','document']),
 titel:z.string().trim().min(1).max(160),hoofdfoto:z.boolean(),
}).strict().refine(x=>x.bron==='foto'?x.type!=='document':x.type==='document'||x.type==='plattegrond','Ongeldig brontype')
 .refine(x=>!x.hoofdfoto||x.type==='foto','Hoofdfoto moet een foto zijn');
export const mediaSelectieSchema=z.array(mediaSelectieItemSchema).max(40).superRefine((items,ctx)=>{
 if(new Set(items.map(x=>x.bron+':'+x.bronId)).size!==items.length)ctx.addIssue({code:'custom',message:'Dubbele selectie'});
 if(items.filter(x=>x.hoofdfoto).length>1)ctx.addIssue({code:'custom',message:'Maximaal één hoofdfoto'});
});
export type MediaSelectieItem=z.infer<typeof mediaSelectieItemSchema>;
export type DossierMediaOptie={bron:'foto'|'document';bronId:string;type:'foto'|'plattegrond'|'document';label:string;vertrouwelijk:boolean};
export const mediaKey=(v:Pick<MediaSelectieItem,'bron'|'bronId'>)=>v.bron+':'+v.bronId;
const label=(v:string|undefined,fallback:string)=>v?.trim().slice(0,160)||fallback;
/** Internal catalogue only, never a public manifest. No storage paths or raw notes. */
export function dossierMediaOpties(objectId:string,fotos:readonly ObjectFoto[],docs:readonly ObjectDocument[]):DossierMediaOptie[]{
 const options:DossierMediaOptie[]=[];
 for(const f of [...fotos].sort((a,b)=>a.volgorde-b.volgorde)){
  if(f.objectId!==objectId||!id.safeParse(f.id).success)continue;
  options.push({bron:'foto',bronId:f.id,type:f.isPlattegrond?'plattegrond':'foto',label:label(f.bijschrift,f.isPlattegrond?'Plattegrond':'Objectfoto'),vertrouwelijk:false});
 }
 for(const d of docs){
  if(d.objectId!==objectId||!id.safeParse(d.id).success)continue;
  // Confidential source files never offered here. A reviewed/redacted copy
  // may be uploaded separately and intentionally selected.
  if(d.vertrouwelijk||d.documenttype==='informatiememorandum')continue;
  // Additional filename guard, not a substitute for authoritative provenance.
  if(/(?:^|[^a-z0-9])im(?:[^a-z0-9]|$)|informatie\s*memorandum|investment\s*memorandum/i.test(d.bestandsnaam))continue;
  if(d.mimeType!=='application/pdf')continue;
  options.push({bron:'document',bronId:d.id,type:'document',label:label(d.bestandsnaam,'Document'),vertrouwelijk:false});
 }
 return options;
}
export function valideerMediaSelectie(items:unknown,options:readonly DossierMediaOptie[]):MediaSelectieItem[]{
 const selected=mediaSelectieSchema.parse(items);
 for(const item of selected){
  const source=options.find(x=>mediaKey(x)===mediaKey(item));
  if(!source||source.vertrouwelijk|| (source.type!==item.type&&!(source.type==='document'&&item.type==='plattegrond')))throw new Error('Bestand behoort niet tot de beschikbare selectie');
 }
 return selected;
}
