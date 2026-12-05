import type {ObjectVastgoed,ObjectFoto,ObjectDocument} from '@/data/mock-data';
import {ASSET_CLASS_LABELS} from '@/data/mock-data';
import {maakDossierVoorstellen} from './dossierVoorstellen';
import {commercialFactsSchema,type CommercialFacts} from './commercialFacts';
import {dossierMediaOpties,mediaSelectieSchema,type MediaSelectieItem} from './mediaSelectie';
import type {PublicatieInhoud} from './publicatieSnapshot';

export type Locatieweergave='adres'|'plaats'|'regio'|'verborgen';
export type StandaardConcept={inhoud:PublicatieInhoud;kenmerken:CommercialFacts;mediaVoorselectie:MediaSelectieItem[];waarschuwingen:string[]};
const clean=(v:unknown,max:number)=>typeof v==='string'&&v.trim()&&v.trim().length<=max?v.trim():null;
const pos=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const types:Record<string,string>={wonen:'Woonvastgoed',winkels:'Winkelvastgoed',kantoren:'Kantoorpand',logistiek:'Logistiek vastgoed',bedrijfshallen:'Bedrijfspand',industrieel:'Industrieel vastgoed',hotels:'Hotelvastgoed',zorgvastgoed:'Zorgvastgoed',mixed_use:'Gemengd vastgoed',ontwikkellocatie:'Ontwikkellocatie'};
/** One-time draft, not a release. Never read internal title, valuation, seller,
 * notes or scenarios. No generated marketing prose or automatic permissions. */
export function maakStandaardConcept(object:ObjectVastgoed,objectId:string,fotos:readonly ObjectFoto[],docs:readonly ObjectDocument[],locatie:Locatieweergave=object.anoniem?'regio':'plaats'):StandaardConcept{
 if(object.id!==objectId||object.softDeletedAt||object.isArchived)throw Error('Object niet beschikbaar');
 const warnings:string[]=[];
 const proposed=maakDossierVoorstellen(object,objectId);
 const type=types[object.type]??ASSET_CLASS_LABELS[object.type]??'Vastgoedobject';
 const plaats=clean(object.plaats,120),regio=clean(object.publiekeRegio,120)??(!object.anoniem?clean(object.provincie,120):null);
 const adres=locatie==='adres'?clean([object.adres,object.postcode,object.plaats].filter(Boolean).join(', '),200):null;
 const loc=locatie==='adres'||locatie==='plaats'?plaats:locatie==='regio'?regio:null;
 const titel=[type,loc].filter(Boolean).join(' – ').slice(0,160);
 // Explicit primary measurement convention; unknown or ambiguous values
 // remain reviewable, never add unrelated surfaces or infer a unit count.
 const preference=object.type==='wonen'?['GO','VVO','BVO']:object.type==='ontwikkellocatie'?['perceel','BVO','GO','VVO']:['VVO','BVO','GO','perceel'];
 const surface=preference.map(k=>proposed.oppervlakten.find(x=>x.type===k)).find(Boolean)??proposed.oppervlakten.find(x=>x.type===null);
 if(proposed.oppervlakten.length>1)warnings.push('Meerdere meetgrondslagen beschikbaar; controleer de gekozen oppervlakte.');
 if(surface&&!surface.type)warnings.push('Meetgrondslag niet vastgesteld.');
 const lookup=(k:string)=>proposed.kenmerken.find(x=>x.veld===k)?.waarde??null;
 // Existing text is a draft source, never proof of redaction/approval.
 // Anonymized location: no raw description, even when object itself is not anonymous.
 const limited=object.anoniem||locatie==='regio'||locatie==='verborgen';
 const description=limited?'':clean(object.objectomschrijving,6000)??'';
 warnings.push(description?'Controleer de bestaande objectomschrijving en keur deze redactioneel goed.':'Laat de objectomschrijving opstellen in het redactieproject van ChatGPT of Claude.');
 if(pos(object.huurinkomsten))warnings.push('Controleer jaarbasis, huurgrondslag en verkoopomvang; BAR en factor blijven uit.');
 if(pos(object.vraagprijs))warnings.push('Controleer de prijsconditie.');
 const inhoud:PublicatieInhoud={titel,regio:loc??'Locatie op aanvraag',vastgoedtype:type,samenvatting:description,vraagprijs:pos(object.vraagprijs)?object.vraagprijs:null,jaarhuur:pos(object.huurinkomsten)?object.huurinkomsten:null,oppervlakte:surface?.waarde??null,verhuursituatie:null,strategie:null};
 const kenmerken=commercialFactsSchema.parse({oppervlakteType:surface?.type??null,huurgrondslag:null,prijsconditie:null,peildatum:null,adres,bouwjaar:lookup('bouwjaar'),energielabel:lookup('energielabel'),aantalEenheden:lookup('aantalEenheden'),bestemming:limited?null:lookup('bestemming'),vergunningstatus:null,transactievoorwaarden:null,rendementsbasisBevestigd:false});
 const options=dossierMediaOpties(objectId,fotos,docs);
 const eligible=options.filter(o=>o.bron==='foto'||(o.bron==='document'&&docs.some(d=>d.id===o.bronId&&d.objectId===objectId&&d.documenttype==='plattegrond'))).slice(0,40);
 const cover=eligible.find(o=>o.type==='foto'&&fotos.some(f=>f.id===o.bronId&&f.objectId===objectId&&f.isHoofdfoto))??eligible.find(o=>o.type==='foto');
 const mediaVoorselectie=mediaSelectieSchema.parse(eligible.map((o,i)=>({bron:o.bron,bronId:o.bronId,type:o.bron==='document'?'plattegrond':o.type,titel:(o.type==='foto'?'Objectfoto':'Plattegrond')+' '+(i+1),hoofdfoto:o===cover})));
 if(mediaVoorselectie.length)warnings.push('Beoordeel foto’s en plattegronden op herleidbaarheid en vertrouwelijkheid vóór opslag van de selectie.');
 return {inhoud,kenmerken,mediaVoorselectie,waarschuwingen:warnings};
}
