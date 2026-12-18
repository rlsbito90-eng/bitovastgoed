import type { AandachtOverzicht } from '@/lib/dashboard/aandacht';
import type { TodayWorkGroups } from '@/lib/tasks/workView';
const signals=['bieding_geldigheid_verstreken','open_bieding','opvolging_kandidaat_achterstallig','geen_activiteit','geen_kandidaat'] as const;
export function buildProactiveContext(aandacht:AandachtOverzicht,work:TodayWorkGroups) {
  const relevant=aandacht.items.filter(item=>signals.some(s=>s===item.signaal));
  const top=relevant.slice(0,6);
  const tasks={achterstallig:work.achterstallig.length,doorgeschoven:work.doorgeschoven.length,vandaag:work.vandaag.length};
  const labels=top.map((item,i)=>({code:'S'+(i+1),id:item.objectId,title:item.titel,label:item.label,action:item.volgendeActie}));
  const counts=Object.fromEntries(signals.map(s=>[s,relevant.filter(item=>item.signaal===s).length]));
  const text=top.length||Object.values(tasks).some(n=>n>0)?
    'Maak een uitvoerbaar commercieel werkplan voor vandaag op basis van deze zichtbare CRM-signalen, in de bestaande prioriteitsvolgorde. Noem de codes S1 enzovoort. Geef concrete vervolgstappen, onderscheid harde deadlines van aandachtspunten, verzin geen kandidaten, objecten, afspraken of bedragen. Taaktellingen zijn geen individuele taakdetails. On-hold dossiers blijven buiten het werkplan. Er wordt niets automatisch uitgevoerd.\n'+JSON.stringify({scope:'geladen_dashboardprojectie',taken:tasks,signaaltellingen:counts,uitgelicht:top.map((item,i)=>({code:'S'+(i+1),type:item.signaal,dagenStil:typeof item.dagenStil==='number'&&Number.isFinite(item.dagenStil)?item.dagenStil:null,overigeSignalen:Number.isSafeInteger(item.extraSignalen)?item.extraSignalen:null}))},null,2):null;
  return {labels,tasks,counts,text,total:relevant.length};
}
