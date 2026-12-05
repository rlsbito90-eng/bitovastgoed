/** Match only the same object/buyer appointment on the same local day.
 * A timed legacy event must match the exact minute; do not hide an unrelated
 * legacy appointment merely because the same buyer attended another visit.
 * Reconcile old fields explicitly when an old appointment is rescheduled. */
export type AgendaVisit = {id:string;object_pipeline_id:string;gepland_op:string;status:string};
export type AgendaPipeline = {id:string;object_id:string;relatie_id:string};
const formatter = new Intl.DateTimeFormat('sv-SE',{
 timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',
 hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});
export function legacyCovered(visits:readonly AgendaVisit[],pipeline:readonly AgendaPipeline[],objectId:string|null,relatieId:string|null,day:string|null,time?:string|null):boolean{
 if(!objectId||!relatieId||!day)return false;
 const ids=new Set(pipeline.filter(p=>p.object_id===objectId&&p.relatie_id===relatieId).map(p=>p.id));
 return visits.some(v=>{
  if(!ids.has(v.object_pipeline_id)||!['gepland','in_uitvoering','afgerond','geannuleerd','niet_verschenen'].includes(v.status))return false;
  const start=new Date(v.gepland_op);
  if(!Number.isFinite(start.getTime()))return false;
  const local=formatter.format(start);
  return local.slice(0,10)===day&&(!time||local.slice(11,16)===time.slice(0,5));
 });
}
