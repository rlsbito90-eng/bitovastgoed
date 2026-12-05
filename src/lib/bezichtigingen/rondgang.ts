import {INTERESSE,magOvergaan,type ChecklistAntwoord,type Interesse,type Status} from './model';
import type {Bezoek} from './planning';
export type RondgangInput={antwoorden:Record<string,ChecklistAntwoord>;observaties:string;interesse:Interesse;prijs:string;bezwaren:string;voorwaarden:string};
export type BezoekWijziging=Pick<Bezoek,'checklist_antwoorden'|'observaties'|'interesse'|'prijsverwachting_eur'|'bezwaren'|'aankoopvoorwaarden'> & {status:Status};
export function rondgangVan(v:Bezoek):RondgangInput {
 return {antwoorden:{...v.checklist_antwoorden},observaties:v.observaties??'',interesse:v.interesse,prijs:v.prijsverwachting_eur==null?'':String(v.prijsverwachting_eur),bezwaren:v.bezwaren??'',voorwaarden:v.aankoopvoorwaarden??''};
}
export function maakRondgangWijziging(v:Bezoek,input:RondgangInput,status:Status):BezoekWijziging {
 if(!['gepland','in_uitvoering'].includes(v.status)||(status!==v.status&&!magOvergaan(v.status,status)))throw new Error('Deze statuswijziging is niet toegestaan.');
 if(!INTERESSE.includes(input.interesse))throw new Error('Ongeldige interesse.');
 const keys=new Set(v.checklist_snapshot.map(i=>i.key));
 if(Object.entries(input.antwoorden).some(([k,a])=>!keys.has(k)||!['open','besproken','niet_van_toepassing'].includes(a)))throw new Error('Ongeldige checklist.');
 const s=input.prijs.trim().replace(',','.');
 if(s&&!/^\d{1,12}(\.\d{1,2})?$/.test(s))throw new Error('Vul de prijsverwachting in euro’s in, zonder duizendtallen.');
 return {status,checklist_antwoorden:{...input.antwoorden},observaties:input.observaties.trim()||null,interesse:input.interesse,prijsverwachting_eur:s?Number(s):null,bezwaren:input.bezwaren.trim()||null,aankoopvoorwaarden:input.voorwaarden.trim()||null};
}
