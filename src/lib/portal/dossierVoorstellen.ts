import type {ObjectVastgoed} from '@/data/mock-data';
import {ASSET_CLASS_LABELS} from '@/data/mock-data';
import type {PublicatieInhoud} from './publicatieSnapshot';
import type {CommercialFacts} from './commercialFacts';

type Kernveld=keyof PublicatieInhoud;
type Kenmerkveld='bouwjaar'|'energielabel'|'aantalEenheden'|'bestemming';
export type Voorstel<K extends string=string>={veld:K;label:string;bron:string;waarde:string|number;toelichting?:string};
export type OppervlakteBron={label:string;type:CommercialFacts['oppervlakteType'];waarde:number};
export type DossierVoorstellen={kern:Voorstel<Kernveld>[];kenmerken:Voorstel<Kenmerkveld>[];oppervlakten:OppervlakteBron[]};
const text=(v:unknown,max:number)=>typeof v==='string'&&v.trim()&&v.trim().length<=max?v.trim():null;
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const boundedInt=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
/** Read-only, internal proposal list. It never writes to the draft or takes
 * notes, seller/contact data, valuation, scenarios or an internal title.
 * Anonymous objects only use expressly public title/region; no free text. */
export function maakDossierVoorstellen(object:ObjectVastgoed,objectId:string,meetgrondslag?:CommercialFacts['oppervlakteType']):DossierVoorstellen{
 const kern:Voorstel<Kernveld>[]=[],kenmerken:Voorstel<Kenmerkveld>[]=[],oppervlakten:OppervlakteBron[]=[];
 if(object.id!==objectId||object.softDeletedAt||object.isArchived)return {kern,kenmerken,oppervlakten};
 const add=(veld:Kernveld,label:string,bron:string,waarde:string|number|null,toelichting?:string)=>{if(waarde!==null)kern.push({veld,label,bron,waarde,toelichting});};
 const fact=(veld:Kenmerkveld,label:string,bron:string,waarde:string|number|null)=>{if(waarde!==null)kenmerken.push({veld,label,bron,waarde});};
 add('titel','Publieke objectnaam','Publieke naam',text(object.publiekeNaam,160));
 add('regio','Regio','Publieke regio'+(!object.anoniem?' / plaats':''),text(object.publiekeRegio,120)??(!object.anoniem?text(object.plaats,120):null));
 add('vastgoedtype','Vastgoedtype','Assetclass',text(ASSET_CLASS_LABELS[object.type],100),'Controleer of dit type voldoende specifiek is.');
 if(!object.anoniem)add('samenvatting','Objectomschrijving','Objectomschrijving uit dossier',text(object.objectomschrijving,6000),'Controleer tekst op herleidbare en vertrouwelijke informatie.');
 add('vraagprijs','Vraagprijs','Vraagprijs',positive(object.vraagprijs)?object.vraagprijs:null,'Geen prijsindicatie of marktwaarde; prijsconditie afzonderlijk controleren.');
 add('jaarhuur','Jaarhuur','Huurinkomsten',positive(object.huurinkomsten)?object.huurinkomsten:null,'Bronbedrag is niet automatisch contractueel of daadwerkelijk ontvangen. Controleer jaarbasis en verkoopomvang.');
 const surfaces:readonly [CommercialFacts['oppervlakteType'],string,unknown][]=[['VVO','VVO',object.oppervlakteVvo],['BVO','BVO',object.oppervlakteBvo],['GO','GO (CRM: GBO)',object.oppervlakteGbo],['perceel','Perceel',object.perceelOppervlakte],[null,'Oppervlakte zonder meetgrondslag',object.oppervlakte]];
 for(const [type,label,waarde] of surfaces)if(positive(waarde))oppervlakten.push({type,label,waarde});
 // No automatic choice between incompatible surface measurements.
 const surface=oppervlakten.find(x=>x.type===(meetgrondslag??null));
 if(surface)add('oppervlakte','Oppervlakte',surface.label,surface.waarde,'Controleer de meetgrondslag en verkoopomvang.');
 fact('bouwjaar','Bouwjaar','Bouwjaar',boundedInt(object.bouwjaar,1000,2100)?object.bouwjaar:null);
 const label=object.energielabelV2??object.energielabel;
 fact('energielabel','Energielabel','Energielabel',typeof label==='string'&&/^(A[+]{0,4}|[B-G])$/.test(label)?label:null);
 fact('aantalEenheden','Aantal eenheden','Aantal units',boundedInt(object.aantalUnits,1,100000)?object.aantalUnits:null);
 if(!object.anoniem)fact('bestemming','Bestemming','Bestemmingsinformatie',text(object.bestemmingsinformatie,200));
 return {kern,kenmerken,oppervlakten};
}
