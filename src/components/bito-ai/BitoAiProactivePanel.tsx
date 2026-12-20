import { Link } from 'react-router-dom';
import type { AandachtOverzicht } from '@/lib/dashboard/aandacht';
import type { TodayWorkGroups } from '@/lib/tasks/workView';
import { buildProactiveContext } from '@/lib/bitoAi/proactiveContext';
import BitoAiContextReview from './BitoAiContextReview';
export default function BitoAiProactivePanel({aandacht,work,ready}:{aandacht:AandachtOverzicht;work:TodayWorkGroups;ready:boolean}){
 const projection=buildProactiveContext(aandacht,work);
 return <BitoAiContextReview scopeKey={JSON.stringify(projection.labels)} title="AI-werkplan" description="Actuele commerciële signalen uit je geladen CRM. Geen automatische betaalde opdrachten." notice="Alleen signaalcodes, categorieën en tellingen worden verzonden. Objectnamen, adressen, notities en taken blijven in CRM." ready={ready} text={projection.text} buttonLabel="Werkplan voorbereiden" summary={<>
  <p className="text-xs text-muted-foreground">{projection.total} dossiers met aandacht · {projection.tasks.achterstallig} achterstallige taken · {projection.tasks.doorgeschoven} doorgeschoven · {projection.tasks.vandaag} vandaag</p>
  {projection.labels.length>0&&<details><summary className="cursor-pointer text-xs text-accent">Bekijk signaalcontext</summary><ul className="mt-2 space-y-2">{projection.labels.map(item=><li key={item.id} className="rounded-md border p-2 text-sm"><Link className="font-medium hover:underline" to={'/objecten/'+encodeURIComponent(item.id)}>{item.code} — {item.title}</Link><p className="text-xs text-muted-foreground">{item.label} · {item.action}</p></li>)}</ul></details>}
 </>}/>;
}
