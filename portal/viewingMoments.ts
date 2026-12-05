import {z} from 'zod';
export const viewingTimes=Array.from({length:16},(_,i)=>String(9+Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00'));
export const momentSchema=z.object({datum:z.iso.date(),tijd:z.string().refine(t=>viewingTimes.includes(t))}).strict();
export type ViewingMoment=z.infer<typeof momentSchema>;
export const viewingMomentsSchema=z.array(momentSchema).min(1).max(5).refine(m=>new Set(m.map(x=>x.datum+'T'+x.tijd)).size===m.length,'Kies unieke momenten');
export const viewingWindowSchema=z.object({vanaf:z.iso.date(),tot:z.iso.date()}).strict().refine(w=>w.vanaf<=w.tot);
export const momentKey=(m:ViewingMoment)=>m.datum+'T'+m.tijd;
export const dateLabel=(d:string)=>new Intl.DateTimeFormat('nl-NL',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
export function monthDays(month:string){
 const [y,m]=month.split('-').map(Number);
 const first=new Date(Date.UTC(y,m-1,1));
 const offset=(first.getUTCDay()+6)%7;
 const days=Array.from({length:new Date(Date.UTC(y,m,0)).getUTCDate()},(_,i)=>month+'-'+String(i+1).padStart(2,'0'));
 return {offset,days,label:new Intl.DateTimeFormat('nl-NL',{month:'long',year:'numeric',timeZone:'UTC'}).format(first)};
}
export function shiftMonth(month:string,offset:number){
 const [y,m]=month.split('-').map(Number);
 return new Date(Date.UTC(y,m-1+offset,1)).toISOString().slice(0,7);
}
export function toggleMoment(current:ViewingMoment[],moment:ViewingMoment):ViewingMoment[]{
 const key=momentKey(moment);
 return current.some(m=>momentKey(m)===key)?current.filter(m=>momentKey(m)!==key):current.length>=5?current:[...current,moment].sort((a,b)=>momentKey(a).localeCompare(momentKey(b)));
}
