import type { ActionRow } from '@/lib/dashboard/actionCenter';
import type { TodayWorkGroups } from '@/lib/tasks/workView';

const categories=['bieding','geldigheid','kandidaat','taak','dossier'] as const;
type Category=typeof categories[number];
function category(row:ActionRow):Category{
  switch(row.id.split(':',1)[0]){
    case 'bid':return 'bieding';
    case 'validity':return 'geldigheid';
    case 'candidate':return 'kandidaat';
    case 'task':return 'taak';
    default:return 'dossier';
  }
}
export function buildActionCenterContext(rows:ActionRow[],work:TodayWorkGroups){
  const taskIds=new Set([...work.achterstallig,...work.doorgeschoven,...work.vandaag].map(t=>t.id));
  const distinct=new Set<string>();
  const dossiers=new Map<string,ActionRow[]>();
  // Only current work not already represented by a central task. Hard deadlines remain first.
  for(const row of [...rows].sort((a,b)=>Number(b.hard)-Number(a.hard))){
    if(row.state!=='required'||row.inWorklist||(row.taskId&&taskIds.has(row.taskId))||distinct.has(row.id))continue;
    distinct.add(row.id);
    const group=dossiers.get(row.objectId)??[];
    group.push(row);dossiers.set(row.objectId,group);
  }
  const groups=[...dossiers.values()];
  const tasks={achterstallig:work.achterstallig.length,doorgeschoven:work.doorgeschoven.length,vandaag:work.vandaag.length};
  const counts=Object.fromEntries(categories.map(k=>[k,groups.flat().filter(r=>category(r)===k).length]));
  const top=groups.slice(0,6);
  const labels=top.map((group,i)=>({code:'S'+(i+1),id:group[0].objectId,title:group[0].title,label:group.map(r=>r.label).join(' · '),action:group.some(r=>r.hard)?'Harde deadline controleren':'Bekijk het actiecentrum'}));
  const text=top.length||Object.values(tasks).some(n=>n>0)?
    'Maak een uitvoerbaar commercieel werkplan voor vandaag met de volgende geanonimiseerde CRM-categorieën. Noem de codes S1 enzovoort. Elke code is één dossier, mogelijk met meerdere onafhankelijke signalen. Geef voorrang aan harde deadlines; de taaktellingen zijn alleen totalen en geen individuele taakdetails. Verzin geen objecten, kandidaten, bedragen, afspraken of specifieke acties. Geplande, wachtende en geparkeerde signalen vallen buiten het werkplan. Een signaal met verstreken harde deadline kan opnieuw actueel zijn. Niets wordt automatisch uitgevoerd.\n'+JSON.stringify({scope:'geladen_actiecentrum',taken:tasks,signaaltellingen:counts,uitgelicht:top.map((group,i)=>({code:'S'+(i+1),types:[...new Set(group.map(category))],aantal:group.length,hardeDeadline:group.some(r=>r.hard),koppelingControleren:group.some(r=>r.verifyLink)}))},null,2):null;
  return {labels,tasks,counts,text,total:groups.length};
}
