import type {PublicatieInhoud} from '../src/lib/portal/publicatieSnapshot';

export type MediaType='foto'|'plattegrond'|'document';
export type MediaItem={id:string;type:MediaType;titel:string;mime:'image/jpeg'|'image/png'|'image/webp'|'application/pdf';bytes:number;hoofdfoto?:boolean};
export type Presentatie={oppervlakteType:'BVO'|'VVO'|'GO'|'perceel'|null;huurgrondslag:'contractueel'|'feitelijk ontvangen'|'indicatief'|null;prijsconditie:'k.k.'|'v.o.n.'|null;peildatum:string|null;adres:string|null;bouwjaar:number|null;energielabel:string|null;aantalEenheden:number|null;rendementsbasisBevestigd?:boolean;bestemming?:string|null;vergunningstatus?:string|null;transactievoorwaarden?:string|null;media:MediaItem[]};
export type ConnectPropositie=PublicatieInhoud&{id:string;revision:number;presentatie?:Presentatie;brochureBeschikbaar?:boolean};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const optionalText=(v:unknown,max:number):string|null=>{if(v===null||v===undefined)return null;if(typeof v!=='string'||!v.trim()||v.length>max)throw new Error('Ongeldige presentatie');return v.trim();};
function oneOf<T extends string>(v:unknown,options:readonly T[]):T|null{if(v===null||v===undefined)return null;if(typeof v!=='string'||!options.includes(v as T))throw new Error('Ongeldige presentatie');return v as T;}
function integer(v:unknown,min:number,max:number):number|null{if(v===null||v===undefined)return null;if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)throw new Error('Ongeldige presentatie');return v;}
export const MAX_MEDIA_BYTES=20*1024*1024;
/** External detail metadata only. No URLs, paths, object IDs, source files,
 * tenant records or authorization claims are projected. Server must independently
 * bind the released facts and media to current publication revision and access. */
export function projectPresentatie(v:unknown):Presentatie|undefined{
 if(v===undefined||v===null)return undefined;
 if(!record(v))throw new Error('Ongeldige presentatie');
 const raw=v.media??[];
 if(!Array.isArray(raw)||raw.length>40)throw new Error('Ongeldige bestanden');
 const ids=new Set<string>();
 const media=raw.map(x=>{
  if(!record(x)||typeof x.id!=='string'||!uuid.test(x.id)||ids.has(x.id))throw new Error('Ongeldig bestand');
  const type=oneOf(x.type,['foto','plattegrond','document'] as const);
  const mime=oneOf(x.mime,['image/jpeg','image/png','image/webp','application/pdf'] as const);
  const titel=optionalText(x.titel,160),bytes=integer(x.bytes,1,MAX_MEDIA_BYTES);
  if(!type||!mime||!titel||bytes===null||(type==='foto'&&mime==='application/pdf')||(type==='document'&&mime!=='application/pdf'))throw new Error('Ongeldig bestand');
  if(x.hoofdfoto!==undefined&&(typeof x.hoofdfoto!=='boolean'||(x.hoofdfoto&&type!=='foto')))throw new Error('Ongeldige hoofdfoto');
  ids.add(x.id);return {id:x.id,type,mime,titel,bytes,...(x.hoofdfoto===true?{hoofdfoto:true}:{})};
 });
 if(media.filter(m=>m.hoofdfoto).length>1)throw new Error('Meerdere hoofdfoto’s');
 if(v.rendementsbasisBevestigd!==undefined&&typeof v.rendementsbasisBevestigd!=='boolean')throw new Error('Ongeldige grondslag');
 const peildatum=optionalText(v.peildatum,10);
 if(peildatum&&(!/^\d{4}-\d{2}-\d{2}$/.test(peildatum)||!Number.isFinite(Date.parse(peildatum))||new Date(peildatum).toISOString().slice(0,10)!==peildatum))throw new Error('Ongeldige peildatum');
 return {oppervlakteType:oneOf(v.oppervlakteType,['BVO','VVO','GO','perceel'] as const),huurgrondslag:oneOf(v.huurgrondslag,['contractueel','feitelijk ontvangen','indicatief'] as const),
  prijsconditie:oneOf(v.prijsconditie,['k.k.','v.o.n.'] as const),peildatum,adres:optionalText(v.adres,200),bouwjaar:integer(v.bouwjaar,1000,2100),
  energielabel:optionalText(v.energielabel,10),aantalEenheden:integer(v.aantalEenheden,1,100000),rendementsbasisBevestigd:v.rendementsbasisBevestigd===true,bestemming:optionalText(v.bestemming,200),vergunningstatus:optionalText(v.vergunningstatus,200),transactievoorwaarden:optionalText(v.transactievoorwaarden,2000),media};
}
export const euro=(v:number)=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:2,minimumFractionDigits:0}).format(v);
export const numberNL=(v:number)=>new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2}).format(v);

/** Same calculation for the online proposition and PDF. Never infer a yield
 * from indicative rent, absent price conditions or an unreviewed sale scope. */
export function gecontroleerdeRendementen(inhoud:PublicatieInhoud,p?:Presentatie){
 if(!p?.rendementsbasisBevestigd||p.huurgrondslag!=='contractueel'||!p.peildatum||p.prijsconditie!=='k.k.'||
 inhoud.vraagprijs===null||inhoud.jaarhuur===null||!Number.isFinite(inhoud.vraagprijs)||!Number.isFinite(inhoud.jaarhuur)||inhoud.vraagprijs<=0||inhoud.jaarhuur<=0)return null;
 const bar=inhoud.jaarhuur/inhoud.vraagprijs*100,factor=inhoud.vraagprijs/inhoud.jaarhuur;
 if(!Number.isFinite(bar)||!Number.isFinite(factor))return null;
 return {bar:numberNL(bar)+'%',factor:numberNL(factor)+'×',basis:'Op basis van contractuele jaarhuur en vraagprijs k.k.'};
}
