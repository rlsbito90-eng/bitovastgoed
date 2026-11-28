import type { PublicatieNiveau, PublicatieStatus } from './publicatieToegang';

/** Curated external fields only. No raw CRM object, document, address or notes object. */
export interface PublicatieInhoud {
  titel: string;
  regio: string;
  vastgoedtype: string;
  samenvatting: string;
  vraagprijs: number | null;
  jaarhuur: number | null;
  oppervlakte: number | null;
  verhuursituatie: string | null;
  strategie: string | null;
}
export interface TeaserInhoud { titel: string; regio: string; vastgoedtype: string; samenvatting: string }
export interface PublicatieConcept {
  id: string; objectId: string; revision: number;
  status: PublicatieStatus; niveau: PublicatieNiveau;
  inhoud: PublicatieInhoud;
  teaser: TeaserInhoud | null;
  relatieMachtigingen: readonly string[];
  accountMachtigingen: readonly string[];
  verkoperToestemmingVersie: string | null;
}
export interface PublicatieSnapshot extends PublicatieConcept {
  status: 'gepubliceerd';
  gepubliceerdOp: string;
  gepubliceerdDoor: string;
}
export type PublicatieBesluit = {ok:true; snapshot:PublicatieSnapshot} | {ok:false; reden:'geen_bevoegdheid'|'versieconflict'|'ongeldige_status'|'geen_toestemming'|'object_niet_beschikbaar'|'onvolledige_inhoud'|'ontbrekende_machtiging'|'teaser_niet_vrijgegeven'};

const tekst=(v:unknown,max:number):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const optTekst=(v:unknown,max:number)=>v===null||tekst(v,max);
const optBedrag=(v:unknown)=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0);
function geldig(v:PublicatieInhoud){
  return tekst(v.titel,160)&&tekst(v.regio,120)&&tekst(v.vastgoedtype,100)&&tekst(v.samenvatting,6000)&&
    optBedrag(v.vraagprijs)&&optBedrag(v.jaarhuur)&&optBedrag(v.oppervlakte)&&optTekst(v.verhuursituatie,150)&&optTekst(v.strategie,200);
}
function maakInhoud(v:PublicatieInhoud):PublicatieInhoud{
  return {titel:v.titel.trim(),regio:v.regio.trim(),vastgoedtype:v.vastgoedtype.trim(),samenvatting:v.samenvatting.trim(),
    vraagprijs:v.vraagprijs,jaarhuur:v.jaarhuur,oppervlakte:v.oppervlakte,verhuursituatie:v.verhuursituatie?.trim()??null,strategie:v.strategie?.trim()??null};
}
function maakTeaser(v:TeaserInhoud):TeaserInhoud{
  return {titel:v.titel.trim(),regio:v.regio.trim(),vastgoedtype:v.vastgoedtype.trim(),samenvatting:v.samenvatting.trim()};
}
function ids(values:readonly string[]){return [...new Set(values.filter(v=>typeof v==='string'&&v.length>0))];}

/** Pure approval rule. Server loads seller permission, object status and actor
 * from authoritative sources, binds review to expected revision, checks recipients,
 * then saves immutable snapshot + audit atomically. Manual content review required:
 * a text field may itself contain identifying information.
 */
export function bereidPublicatieVoor(input:{
  actor:{id:string;rollen:readonly string[]}|null;
  concept:PublicatieConcept;
  expectedRevision:number;
  actueleToestemmingVersie:string|null;
  objectBeschikbaar:boolean;
  teaserGoedgekeurd:boolean;
  nu:string;
}):PublicatieBesluit{
  const {actor,concept}=input;
  if(!actor?.id||!actor.rollen.some(r=>r==='admin'||r==='medewerker'))return {ok:false,reden:'geen_bevoegdheid'};
  if(!Number.isSafeInteger(concept.revision)||concept.revision<0||concept.revision>=Number.MAX_SAFE_INTEGER||concept.revision!==input.expectedRevision)return {ok:false,reden:'versieconflict'};
  if(concept.status!=='concept'&&concept.status!=='gepauzeerd')return {ok:false,reden:'ongeldige_status'};
  if(!concept.verkoperToestemmingVersie||concept.verkoperToestemmingVersie!==input.actueleToestemmingVersie)return {ok:false,reden:'geen_toestemming'};
  if(input.objectBeschikbaar!==true)return {ok:false,reden:'object_niet_beschikbaar'};
  if(!concept.id||!concept.objectId||!geldig(concept.inhoud)||!Number.isFinite(Date.parse(input.nu)))return {ok:false,reden:'onvolledige_inhoud'};
  const relatieMachtigingen=concept.niveau==='geselecteerd'?ids(concept.relatieMachtigingen):[];
  const accountMachtigingen=concept.niveau==='vertrouwelijk'?ids(concept.accountMachtigingen):[];
  if((concept.niveau==='geselecteerd'&&!relatieMachtigingen.length)||(concept.niveau==='vertrouwelijk'&&!accountMachtigingen.length))return {ok:false,reden:'ontbrekende_machtiging'};
  if(!['openbaar','besloten','geselecteerd','vertrouwelijk'].includes(concept.niveau))return {ok:false,reden:'onvolledige_inhoud'};
  let teaser:TeaserInhoud|null=null;
  if(concept.niveau==='openbaar'){
    const t=concept.teaser;
    if(!input.teaserGoedgekeurd||!t||!tekst(t.titel,160)||!tekst(t.regio,120)||!tekst(t.vastgoedtype,100)||!tekst(t.samenvatting,800))return {ok:false,reden:'teaser_niet_vrijgegeven'};
    teaser=maakTeaser(t);
  }
  return {ok:true,snapshot:{
    id:concept.id,objectId:concept.objectId,revision:concept.revision+1,status:'gepubliceerd',niveau:concept.niveau,
    inhoud:maakInhoud(concept.inhoud),teaser,relatieMachtigingen,accountMachtigingen,
    verkoperToestemmingVersie:concept.verkoperToestemmingVersie,gepubliceerdOp:input.nu,gepubliceerdDoor:actor.id,
  }};
}

/** Call only AFTER current server-side authorization. Deliberately excludes CRM
 * object ID, creator, permission lists and consent records. */
export function projecteerBeslotenPropositie(snapshot:PublicatieSnapshot){
  return {id:snapshot.id,revision:snapshot.revision,...maakInhoud(snapshot.inhoud)};
}
export function projecteerOpenbareTeaser(snapshot:PublicatieSnapshot){
  return snapshot.status==='gepubliceerd'&&snapshot.niveau==='openbaar'&&snapshot.teaser
    ? {id:snapshot.id,...maakTeaser(snapshot.teaser)}:null;
}
