import { checklistVoor, type VastgoedType, type Status, type ChecklistItem, type ChecklistAntwoord, type Interesse } from './model';
export type KandidaatOptie = { id:string; objectId:string; relatieId?:string; objectNaam:string; relatieNaam:string; fase:string; feeAkkoord:boolean; vraagprijs?:number; vervolgactie?:string; vervolgdatum?:string };
export type Bezoek = { id:string; object_pipeline_id:string; gepland_op:string; status:Status; vastgoedtype:VastgoedType; doel:string|null; checklist_snapshot:ChecklistItem[]; checklist_antwoorden:Record<string,ChecklistAntwoord>; observaties:string|null; interesse:Interesse; prijsverwachting_eur:number|null; bezwaren:string|null; aankoopvoorwaarden:string|null; contactmoment_id:string|null; afgerond_op?:string|null; vervolgactie:string|null; vervolgdatum:string|null; revisie:number; updated_at:string };
export type PlanInput = Pick<Bezoek,'id'|'object_pipeline_id'|'gepland_op'|'vastgoedtype'|'doel'|'checklist_snapshot'>;
export const STATUS_LABELS:Record<Status,string> = { gepland:'Gepland',in_uitvoering:'In uitvoering',afgerond:'Afgerond',geannuleerd:'Geannuleerd',niet_verschenen:'Niet verschenen' };
export const TYPE_LABELS:Record<VastgoedType,string> = { residentieel:'Residentieel beleggingsvastgoed',commercieel:'Commercieel beleggingsvastgoed',transformatie:'Transformatie',ontwikkeling:'Ontwikkellocatie',bedrijfspand:'Bedrijfspand',zorg:'Zorgvastgoed',kamerverhuur:'Kamerverhuur',portefeuille:'Portefeuille' };
const formatter = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const amsterdamInvoer = (iso:string) => formatter.format(new Date(iso)).replace(' ','T');
export const toonBezoektijd = (iso:string) => new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',dateStyle:'medium',timeStyle:'short'}).format(new Date(iso));
/** Modern Amsterdam time (CET/CEST). Reject DST gaps and ambiguous repeated hours. */
export function amsterdamNaarIso(invoer:string):string {
  if(!/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(invoer)) throw new Error('Kies een geldige datum en tijd (2000–2099).');
  const tijd=Date.parse(invoer+'Z');
  if(!Number.isFinite(tijd)) throw new Error('Kies een geldige datum en tijd.');
  const opties=[60,120].map(offset=>new Date(tijd-offset*60000).toISOString()).filter(iso=>amsterdamInvoer(iso)===invoer);
  if(opties.length!==1) throw new Error('Deze lokale tijd bestaat niet of is dubbel door de klokwisseling. Kies een ander tijdstip.');
  return opties[0];
}
export function maakPlanning(id:string,kandidaat:KandidaatOptie,type:VastgoedType,tijd:string,doel:string):PlanInput {
  if(!kandidaat.id || ['afgevallen','afgerond'].includes(kandidaat.fase)) throw new Error('Selecteer een actieve kandidaat.');
  return {id,object_pipeline_id:kandidaat.id,gepland_op:amsterdamNaarIso(tijd),vastgoedtype:type,doel:doel.trim()||null,checklist_snapshot:checklistVoor(type)};
}
export type BezoekFilter = 'aankomend'|'aandacht'|'historie'|'alles';
export function filterBezoeken(bezoeken:readonly Bezoek[], filter:BezoekFilter,nu:string):Bezoek[] {
  return bezoeken.filter(v=>{
    const actief=v.status==='gepland'||v.status==='in_uitvoering';
    if(filter==='alles')return true;
    if(filter==='historie')return !actief;
    if(filter==='aandacht')return v.status==='in_uitvoering'||(v.status==='gepland'&&Date.parse(v.gepland_op)<Date.parse(nu));
    return v.status==='gepland'&&Date.parse(v.gepland_op)>=Date.parse(nu);
  }).sort((a,b)=>filter==='historie'?Date.parse(b.gepland_op)-Date.parse(a.gepland_op):Date.parse(a.gepland_op)-Date.parse(b.gepland_op));
}
