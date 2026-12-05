import {euro,numberNL,projectPresentatie,gecontroleerdeRendementen,type ConnectPropositie,type MediaItem} from './presentatie';

export type DocumentVariant='im'|'brochure';
export type DocumentMode='concept'|'vrijgegeven';
export type DocumentRow={label:string;waarde:string};
export type DocumentModel={variant:DocumentVariant;mode:DocumentMode;titel:string;regio:string;vastgoedtype:string;revision:number;
 datum:string;peildatum:string|null;samenvatting:string;kerncijfers:DocumentRow[];kenmerken:DocumentRow[];media:MediaItem[];watermerk:string|null};
const row=(label:string,waarde:string):DocumentRow=>({label,waarde});
const safeText=(value:unknown,max:number):string=>{
 if(typeof value!=='string'||value.length>max)throw new Error('Ongeldige documentinhoud');
 return value.trim();
};
function amount(v:unknown){if(v===null)return null;if(typeof v!=='number'||!Number.isFinite(v)||v<0)throw new Error('Ongeldige waarde');return v;}
/** Pure allowlisted document projection; a caller must authorize the exact
 * current release independently. Never pass a raw object record to the renderer.
 * The optional watermark must come from a trusted server, not a browser claim. */
export function maakDocumentModel(input:ConnectPropositie,options:{variant:DocumentVariant;mode:DocumentMode;datum:string;watermerk?:string|null}):DocumentModel{
 if(!['im','brochure'].includes(options.variant)||!['concept','vrijgegeven'].includes(options.mode)||
 !Number.isSafeInteger(input.revision)||input.revision<0||!/^\d{4}-\d{2}-\d{2}$/.test(options.datum)||!Number.isFinite(Date.parse(options.datum))||new Date(options.datum).toISOString().slice(0,10)!==options.datum)throw new Error('Ongeldige documentversie');
 if(options.variant==='im'&&options.mode!=='concept')throw new Error('IM uitsluitend intern');
 const titel=safeText(input.titel,160),regio=safeText(input.regio,120),vastgoedtype=safeText(input.vastgoedtype,100),samenvatting=safeText(input.samenvatting,6000);
 if(!titel||!regio||!vastgoedtype||!samenvatting)throw new Error('Onvolledige presentatie');
 const p=projectPresentatie(input.presentatie);
 const prijs=amount(input.vraagprijs),huur=amount(input.jaarhuur),m2=amount(input.oppervlakte);
 const kerncijfers:DocumentRow[]=[];
 if(prijs!==null)kerncijfers.push(row('Vraagprijs',euro(prijs)+(p?.prijsconditie?' '+p.prijsconditie:'')));
 if(huur!==null)kerncijfers.push(row('Jaarhuur',euro(huur)+' ('+(p?.huurgrondslag??'grondslag niet gespecificeerd')+')'));
 if(m2!==null)kerncijfers.push(row('Oppervlakte',numberNL(m2)+' m²'+(p?.oppervlakteType?' '+p.oppervlakteType:' (meetsoort niet gespecificeerd)')));
 const rendement=gecontroleerdeRendementen(input,p);
 if(rendement){kerncijfers.push(row('BAR',rendement.bar),row('Factor',rendement.factor),row('Rendementsgrondslag',rendement.basis));}
 const kenmerken=[row('Vastgoedtype',vastgoedtype),row('Regio',regio)];
 if(p?.adres)kenmerken.push(row('Adres',p.adres));
 if(p?.bouwjaar!=null)kenmerken.push(row('Bouwjaar',String(p.bouwjaar)));
 if(p?.energielabel)kenmerken.push(row('Energielabel',p.energielabel));
 if(p?.aantalEenheden!=null)kenmerken.push(row('Aantal eenheden',numberNL(p.aantalEenheden)));
 if(input.verhuursituatie)kenmerken.push(row('Verhuursituatie',safeText(input.verhuursituatie,150)));
 if(p?.bestemming)kenmerken.push(row('Bestemming',p.bestemming));
 if(p?.vergunningstatus)kenmerken.push(row('Vergunningstatus',p.vergunningstatus));
 if(p?.transactievoorwaarden)kenmerken.push(row('Transactievoorwaarden',p.transactievoorwaarden));
 if(input.strategie)kenmerken.push(row('Strategie',safeText(input.strategie,200)));
 return {variant:options.variant,mode:options.mode,titel,regio,vastgoedtype,revision:input.revision,datum:options.datum,peildatum:p?.peildatum??null,samenvatting,kerncijfers,kenmerken,media:p?.media??[],watermerk:options.watermerk?safeText(options.watermerk,160):null};
}
