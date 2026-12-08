import {STATUS_LABELS,TYPE_LABELS,toonBezoektijd,type Bezoek,type KandidaatOptie} from './planning';
export const INTERESSE_LABELS={onbekend:'Onbekend',geen:'Geen interesse',twijfel:'Twijfel',serieus:'Serieuze interesse',koopvoorstel:'Bereid tot koopvoorstel'} as const;
export function internVerslag(v:Bezoek,k?:KandidaatOptie):string{
 const checklist=v.checklist_snapshot.map(i=>'- '+i.label+': '+({open:'Open',besproken:'Besproken',niet_van_toepassing:'N.v.t.'}[v.checklist_antwoorden[i.key]??'open'])).join('\n');
 return ['INTERN BEZICHTIGINGSVERSLAG',k?.objectNaam??'Object niet beschikbaar',k?.relatieNaam??'Kandidaat niet beschikbaar','Gepland: '+toonBezoektijd(v.gepland_op),'Status: '+STATUS_LABELS[v.status],'Type: '+TYPE_LABELS[v.vastgoedtype],
 'Doel: '+(v.doel??'Niet vastgelegd'),'Gespreksleidraad:\n'+checklist,'Observaties: '+(v.observaties??'Niet vastgelegd'),'Interesse: '+INTERESSE_LABELS[v.interesse],
 'Prijsverwachting (geen bod): '+(v.prijsverwachting_eur==null?'Niet vastgelegd':new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(v.prijsverwachting_eur)),
 'Bezwaren: '+(v.bezwaren??'Niet vastgelegd'),'Aankoopvoorwaarden: '+(v.aankoopvoorwaarden??'Niet vastgelegd'),'Afgesproken vervolg: '+(v.vervolgactie? v.vervolgactie+' · '+v.vervolgdatum:'Niet vastgelegd')].join('\n\n');
}
/** Never derive external content from internal notes, fee, bidder identity or price. */
export function verkoperConcept(tekst:string):string{
 const inhoud=tekst.trim();
 return inhoud?'Goedemiddag,\n\nHierbij een korte terugkoppeling naar aanleiding van de bezichtiging.\n\n'+inhoud+'\n\nMet vriendelijke groet,':'';
}
