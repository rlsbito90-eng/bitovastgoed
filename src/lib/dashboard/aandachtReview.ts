import type { AandachtItem, AandachtOverzicht } from './aandacht';
import { localDateKey } from '@/lib/tasks/workView';

export type ReviewMode='wachten'|'uitgesteld'|'heropenen';
export interface AandachtReview { objectId:string; sleutel:string; mode:ReviewMode; reviewOn:string|null; reason:string }
export type BeheerstItem = { item:AandachtItem; mode:'gepland'|'wachten'|'uitgesteld'; reviewOn:string; reason?:string };
export function reviewDatumGeldig(item:AandachtItem,datum:string,now:Date){
 const today=localDateKey(now), b=item.beoordeling;
 const max=new Date(now);max.setDate(max.getDate()+90);
 const dateValid=/^\d{4}-\d{2}-\d{2}$/.test(datum)&&Number.isFinite(Date.parse(datum))&&new Date(datum+'T12:00:00Z').toISOString().slice(0,10)===datum;
 return !!b&&!b.blokkade&&b.sleutel.length<=8000&&dateValid&&datum>today&&datum<=localDateKey(max)&&
   (!b.uitersteReview||datum<b.uitersteReview);
}
export function verdeelAandacht(overzicht:AandachtOverzicht,reviews:AandachtReview[],now:Date){
 const byObject=new Map(reviews.map(r=>[r.objectId,r]));
 const items:AandachtItem[]=[],beheerst:BeheerstItem[]=[];
 for(const item of overzicht.gepland??[]){
   if(item.geplandTot&&item.geplandTot>localDateKey(now))beheerst.push({item,mode:'gepland',reviewOn:item.geplandTot});
   else items.push(item);
 }
 for(const item of overzicht.items){
   const review=byObject.get(item.objectId);
   if(review&&review.mode!=='heropenen'&&review.reviewOn&&review.sleutel===item.beoordeling?.sleutel&&reviewDatumGeldig(item,review.reviewOn,now))
      beheerst.push({item,mode:review.mode,reviewOn:review.reviewOn,reason:review.reason});
   else items.push(item);
 }
 return {...overzicht,items,beheerst};
}
