// Proposed convenience defaults only, never evidence of agreed commercial terms.
import {z} from 'zod';
export const DEFAULT_PAYMENT='Binnen 14 kalenderdagen na het passeren van de notariële leveringsakte, op basis van de factuur.';
export const DEFAULT_BASIS='De uiteindelijke overeengekomen koopsom exclusief btw, overdrachtsbelasting en afzonderlijke kosten koper.';
export const DEFAULT_BUYER_WORK='Introductie van de propositie, begeleiding van onderzoek, onderhandelingen en het aankooptraject, voor zover afzonderlijk overeengekomen.';
export const DEFAULT_SELLER_WORK='Positionering, selectie en introductie van kopers, begeleiding van onderhandelingen en het verkooptraject, voor zover afzonderlijk overeengekomen.';
export const proposedObjectDefaults={
 transactionScope:'Rechtstreekse aankoop/verkoop van het gehele geselecteerde vastgoedobject zoals omschreven in het dossier.',
 basis:DEFAULT_BASIS,payment:DEFAULT_PAYMENT,
 exclusivity:'Geen algemene verkoopexclusiviteit; uitsluitend afzonderlijk overeengekomen publicatie-exclusiviteit.',
 duration:'Vanaf schriftelijk akkoord; einde bij voltooiing of schriftelijke beëindiging conform de toepasselijke afspraken.',
 existingRelations:'Aantoonbaar bestaande relaties en reeds lopende trajecten blijven uitgezonderd; afzonderlijke specificatie indien van toepassing.',
 channels:'Bito Connect, uitsluitend besloten verspreiding.',
 exceptions:'Bestaande relaties, reeds lopende trajecten en eigen verkooprechten blijven onverlet; overige uitzonderingen afzonderlijk overeenkomen.',
 audience:'Vooraf geselecteerde zakelijke relaties met toepasselijke geheimhoudingsvoorwaarden.',
 locationVisibility:'Regio en gemeente; exact adres uitsluitend na afzonderlijke toestemming.',
 mediaScope:'Uitsluitend afzonderlijk toegestane foto’s en documenten; geen onnodige persoonsgegevens of huurdersgegevens; toepasselijke NDA vereist.'
} as const;
export const proposedTermChoices={
 transactionScope:[proposedObjectDefaults.transactionScope,'Rechtstreekse verkoop van een nader omschreven gedeelte van het object.'],
 work:[DEFAULT_BUYER_WORK,DEFAULT_SELLER_WORK,'Uitsluitend introductie en het samenbrengen van partijen.'],
 basis:[DEFAULT_BASIS],
 exclusivity:[proposedObjectDefaults.exclusivity,'Afzonderlijk overeengekomen verkoopexclusiviteit; exacte duur en uitzonderingen specificeren.'],
 duration:[proposedObjectDefaults.duration],
 existingRelations:[proposedObjectDefaults.existingRelations],
 channels:[proposedObjectDefaults.channels,'Bito Connect en afzonderlijk toegestane rechtstreekse introducties binnen het netwerk.'],
 exceptions:[proposedObjectDefaults.exceptions],
 audience:[proposedObjectDefaults.audience,'Uitsluitend individueel geselecteerde relaties, na toestemming.'],
 locationVisibility:[proposedObjectDefaults.locationVisibility,'Uitsluitend regio, geen exact adres.','Exact adres uitsluitend binnen de besloten, toegestane doelgroep.'],
 mediaScope:[proposedObjectDefaults.mediaScope,'Uitsluitend een geanonimiseerde samenvatting; overige stukken na afzonderlijke toestemming.']
} as const;
const safe=z.string().trim().min(1).max(1000).refine(v=>!/[{}\[\]\x00-\x1f\x7f]/u.test(v));
export const splitPaymentSchema=z.object({
 firstPercent:z.number().int().min(1).max(99),
 signingDays:z.number().int().min(0).max(90),
 deliveryDays:z.number().int().min(1).max(90),
 noDelivery:z.enum(['terugbetalen','maatwerk']),
 noDeliveryTerms:safe.optional()
}).strict().superRefine((v,ctx)=>{
 if((v.noDelivery==='maatwerk')!==!!v.noDeliveryTerms)ctx.addIssue({code:'custom',path:['noDeliveryTerms'],message:'Leg de gevolgen bij uitblijven van levering expliciet vast.'});
});
export type SplitPayment=z.infer<typeof splitPaymentSchema>;
export function splitPaymentText(raw:unknown){
 const p=splitPaymentSchema.parse(raw);
 const timing=(days:number,zero:string,after:string)=>days===0?zero:'binnen '+days+' kalenderdagen na '+after;
 return p.firstPercent+'% van de op de getekende koopovereenkomst berekende vergoeding '+timing(p.signingDays,'bij ondertekening van de koopovereenkomst','ondertekening van de koopovereenkomst')+'; de resterende '+(100-p.firstPercent)+'% '+('binnen '+p.deliveryDays+' kalenderdagen na notariële levering')+'. Bij levering wordt de definitieve vergoeding berekend op de overeengekomen grondslag en de eerste termijn verrekend.';
}
export function splitNoDeliveryText(raw:unknown){
 const p=splitPaymentSchema.parse(raw);
 return p.noDelivery==='terugbetalen'?'Als de levering definitief uitblijft, wordt de eerste termijn terugbetaald en is geen restant verschuldigd.':'Als levering definitief uitblijft geldt uitsluitend de volgende voorgestelde regeling, onder voorbehoud van afzonderlijke juridische beoordeling: '+p.noDeliveryTerms;
}
export function applySplitPaymentVariant(text:string,raw:unknown){
 const p=splitPaymentSchema.parse(raw);
 const trigger='De succesvergoeding is uitsluitend verschuldigd bij succesvolle voltooiing van de concreet door Bemiddelaar aangebrachte transactie; bij een directe vastgoedkoop is dat de notariële levering.';
 const failure='Zonder geslaagde transactie is geen succesfee verschuldigd, behoudens een afzonderlijk overeengekomen en rechtsgeldige regeling.';
 if(text.split(trigger).length!==2||text.split(failure).length!==2||!text.includes(splitPaymentText(p)))throw Error('payment_variant_source_changed');
 return text.replace(trigger,()=> 'In afwijking van de standaardregeling stellen partijen een betaling in twee termijnen voor: de eerste termijn bij of na ondertekening van de koopovereenkomst, het restant na notariële levering. Deze variant vereist afzonderlijke juridische beoordeling en uitdrukkelijk akkoord.').replace(failure,()=>splitNoDeliveryText(p));
}
// Separate full-payment proposal, not a split with an invalid 100% first term.
export const fullSigningPaymentSchema=z.object({
 noDelivery:z.enum(['terugbetalen','maatwerk']),
 noDeliveryTerms:safe.optional()
}).strict().superRefine((v,ctx)=>{
 if((v.noDelivery==='maatwerk')!==!!v.noDeliveryTerms)ctx.addIssue({code:'custom',path:['noDeliveryTerms'],message:'Leg de gevolgen bij uitblijven van levering expliciet vast.'});
});
export type FullSigningPayment=z.infer<typeof fullSigningPaymentSchema>;
export const FULL_SIGNING_PAYMENT='100% van de op de getekende koopovereenkomst berekende vergoeding bij ondertekening van de koopovereenkomst, op basis van de factuur. Bij levering wordt de definitieve vergoeding berekend op de overeengekomen grondslag en de reeds betaalde vergoeding verrekend.';
export function applyFullSigningPaymentVariant(text:string,raw:unknown){
 const p=fullSigningPaymentSchema.parse(raw);
 const trigger='De succesvergoeding is uitsluitend verschuldigd bij succesvolle voltooiing van de concreet door Bemiddelaar aangebrachte transactie; bij een directe vastgoedkoop is dat de notariële levering.';
 const failure='Zonder geslaagde transactie is geen succesfee verschuldigd, behoudens een afzonderlijk overeengekomen en rechtsgeldige regeling.';
 if(text.split(trigger).length!==2||text.split(failure).length!==2||!text.includes(FULL_SIGNING_PAYMENT))throw Error('payment_variant_source_changed');
 const noDelivery=p.noDelivery==='terugbetalen'?'Als de levering definitief uitblijft, wordt de volledige betaalde vergoeding terugbetaald en is geen restant verschuldigd.':'Als levering definitief uitblijft geldt uitsluitend de volgende voorgestelde regeling, onder voorbehoud van afzonderlijke juridische beoordeling: '+p.noDeliveryTerms;
 return text.replace(trigger,()=> 'In afwijking van de standaardregeling stellen partijen voor dat de volledige vergoeding bij ondertekening van de koopovereenkomst wordt betaald. Deze variant vereist afzonderlijke juridische beoordeling en uitdrukkelijk akkoord.').replace(failure,()=>noDelivery);
}
export function describeObjectPreviewError(error:unknown):string{
 if(error instanceof z.ZodError){
  const paths=error.issues.map(i=>i.path.join('.')).filter(Boolean);
  const names:Record<string,string>={transactionScope:'transactieomvang',sellerRepresentative:'naam verkoper / vertegenwoordiger',buyerRepresentative:'naam koper / vertegenwoordiger',sellerCapacity:'hoedanigheid verkoper',buyerCapacity:'hoedanigheid koper','fee.work':'werkzaamheden','fee.basis':'courtagegrondslag','fee.payment':'betalingsregeling','mandate.deadline':'uiterste publicatiedatum','mandate.days':'publicatieduur','mandate.start':'startmoment','mandate.channels':'distributiekanalen','mandate.exceptions':'publicatie-uitzonderingen','mandate.audience':'doelgroep','mandate.locationVisibility':'locatiezichtbaarheid','mandate.mediaScope':'media en documenten','sellerEngagement.reference':'opdrachtreferentie','sellerEngagement.tailMonths':'nawerking','sellerEngagement.duration':'opdrachtduur','sellerEngagement.exclusivity':'verkoopexclusiviteit','sellerEngagement.existingRelations':'bestaande relaties',kvk_nummer:'KvK-nummer',vestigingsadres:'adres',vestigingsplaats:'plaats',firstPercent:'percentage eerste termijn',signingDays:'termijn na ondertekening',deliveryDays:'termijn na levering',noDelivery:'regeling bij uitblijven levering',noDeliveryTerms:'afwijkende regeling bij uitblijven levering'};
  const readable=[...new Set(paths.map(p=>names[p]??names[p.split('.').at(-1)??'']??p))];
  return readable.length?'Controleer de volgende velden: '+readable.join(', ')+'.':'Controleer de gekozen hoedanigheid, commerciële zijde en toepasselijke voorwaarden.';
 }
 const messages:Record<string,string>={missing_or_unexpected_identity_supplement:'Vul uitsluitend alle ontbrekende identiteitsgegevens van de geselecteerde partijen in.',commercial_source_mismatch:'De commerciële afspraak is gewijzigd of niet meer beschikbaar. Vernieuw de dossierbronnen.',unsupported_or_changed_fee:'De gekozen commerciële registratie is gewijzigd of gebruikt een nog niet ondersteunde feegrondslag.',seller_object_scope_mismatch:'Het object of de gekoppelde verkoper is gewijzigd. Vernieuw de dossierbronnen.',seller_identity_mismatch:'De verkopersrelatie is gewijzigd. Vernieuw de dossierbronnen.',buyer_identity_mismatch:'De kopersrelatie is gewijzigd. Vernieuw de dossierbronnen.',dossier_sources_changed:'Dossierbronnen zijn tijdens het samenstellen gewijzigd. Vernieuw de bronnen.',document_sources_changed:'De documenttekst is tijdens het samenstellen gewijzigd. Probeer opnieuw.',payment_variant_source_changed:'De betaaltekst van het bronconcept wijkt af. De termijnvariant kan niet veilig worden samengesteld.',commercial_terms_not_confirmed:'Controleer en verwerk eerst de bestaande exacte commerciële voorwaarden.',operator_profile_required:'De centrale bedrijfsgegevens ontbreken.',buyer_identity_anchor_changed:'De koperfee-brontekst is gewijzigd; de contractspartij kan niet veilig worden ingevuld.',conflicting_commercial_side:'Er bestaan tegenstrijdige commerciële afspraken.',unapproved_concept_required:'Een benodigd juridisch concept is niet beschikbaar in de conceptomgeving.'};
 return error instanceof Error&&Object.hasOwn(messages,error.message)?messages[error.message]:'Samenstelling niet mogelijk. Controleer de ingevulde gegevens en actuele bronnen.';
}
