import { z } from 'zod';
import {readTypedRuntimeMode,TYPED_RUNTIME_MODE_HEADER,type TypedRuntimeMode} from './typedObjectConfigReview';
import {agreementDraftSchema,type AgreementDraft} from './agreementPolicy';
import type { PublicatieConcept,PublicatieInhoud } from './publicatieSnapshot';
import {mediaSelectieSchema,type MediaSelectieItem} from './mediaSelectie';

import {commercialFactsSchema,type CommercialFacts} from './commercialFacts';
const id=z.string().uuid();
const status=z.enum(['concept','gepubliceerd','gepauzeerd','gearchiveerd']);
const level=z.enum(['openbaar','besloten','geselecteerd','vertrouwelijk']);
const text=z.string().max(6000);
const amount=z.number().finite().nonnegative().nullable();
const content=z.object({titel:z.string().max(160),regio:z.string().max(120),vastgoedtype:z.string().max(100),samenvatting:text,
 vraagprijs:amount,jaarhuur:amount,oppervlakte:amount,verhuursituatie:z.string().max(150).nullable(),strategie:z.string().max(200).nullable()}).strict();
const teaser=z.object({titel:z.string().max(160),regio:z.string().max(120),vastgoedtype:z.string().max(100),samenvatting:z.string().max(800)}).strict();
const concept=z.object({id,objectId:id,revision:z.number().int().nonnegative(),status,niveau:level,inhoud:content,
 teaser:teaser.nullable(),relatieMachtigingen:z.array(id).max(500),accountMachtigingen:z.array(id).max(500),verkoperToestemmingVersie:id.nullable()}).strict();
const mandate=z.discriminatedUnion('status',[z.object({status:z.literal('ontbreekt')}).strict(),z.object({status:z.enum(['akkoord','actief','verlopen','opgezegd','toestemming_vervallen']),id,vorm:z.enum(['publicatie','volledig']),dagen:z.number().int(),nawerkingMaanden:z.number().int(),partij:z.string(),akkoordOp:z.string(),uiterlijkPubliceren:z.string().nullable(),start:z.string().nullable(),startwijze:z.enum(['publicatie','akkoord','handmatig']).optional(),einde:z.string().nullable(),opgezegdOp:z.string().nullable(),reden:z.string().nullable()}).strict()]);
export type MandateStatus=z.infer<typeof mandate>;
export const mandateRegistration=z.object({actie:z.literal('mandaat_registreren'),expectedMandate:id.nullable(),partijId:id,vorm:z.enum(['publicatie','volledig']),dagen:z.union([z.literal(14),z.literal(30),z.literal(45),z.literal(60),z.literal(90)]),nawerkingMaanden:z.number().int().min(0).max(12),akkoordOp:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),startwijze:z.enum(['publicatie','akkoord','handmatig']).optional(),startdatum:z.iso.date().nullable().optional(),uiterlijkPubliceren:z.iso.date().nullable(),tekst:z.string().trim().min(1).max(12000),uitzonderingen:z.string().max(3000),bewijs:z.string().trim().min(1).max(500),kanaal:z.enum(['email','whatsapp','overeenkomst']),niveau:z.enum(['besloten','geselecteerd','vertrouwelijk']),locatie:z.enum(['verborgen','regio','plaats','adres']),media:z.object({fotos:z.boolean(),documenten:z.boolean()}).strict(),gecontroleerd:z.literal(true)}).strict();
export const mandateTermination=z.object({actie:z.literal('mandaat_opzeggen'),expectedMandate:id,reden:z.string().trim().min(1).max(500)}).strict();
export type MandateRegistration=z.infer<typeof mandateRegistration>;
const choice=z.object({id,label:z.string().min(1).max(250)}).strict();
const renewalHash=z.string().regex(/^[0-9a-f]{64}$/);
const renewalDays=z.union([z.literal(14),z.literal(30),z.literal(45),z.literal(60),z.literal(90)]);
export const renewalPrepare=z.object({actie:z.literal('mandaat_verlenging_voorbereiden'),expectedMandate:id,contactId:id,dagen:renewalDays,startdatum:z.iso.date().nullable()}).strict();
export const renewalReview=z.object({actie:z.literal('mandaat_verlenging_beoordelen'),proposalId:id,hash:renewalHash,akkoordOp:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/),bewijs:z.string().trim().min(1).max(500),kanaal:z.enum(['email','whatsapp','overeenkomst']),gecontroleerd:z.literal(true)}).strict();
export const renewalActivate=z.object({actie:z.literal('mandaat_verlenging_activeren'),proposalId:id,hash:renewalHash,bevestigd:z.literal(true)}).strict();
const renewalSnapshot=z.object({type:z.literal('verlenging'),partij:z.string(),contact:z.string(),huidigMandaat:id,huidigEinde:z.iso.datetime({offset:true}),startwijze:z.enum(['aansluitend','handmatig']),start:z.iso.datetime({offset:true}),einde:z.iso.datetime({offset:true}),dagen:renewalDays,vorm:z.enum(['publicatie','volledig']),nawerkingMaanden:z.number().int().min(0).max(12),tekst:z.string(),uitzonderingen:z.string(),niveau:z.enum(['besloten','geselecteerd','vertrouwelijk']),locatie:z.enum(['verborgen','regio','plaats','adres']),media:z.object({fotos:z.boolean(),documenten:z.boolean()}).strict()}).strict();
export const renewalWorkspace=z.object({contacten:z.array(choice).max(100),voorstellen:z.array(z.object({id,contactId:id,predecessorId:id,status:z.enum(['voorbereid','gecontroleerd','geactiveerd','verlopen']),voorwaarden:renewalSnapshot,hash:renewalHash,geldigTot:z.string(),aangemaaktOp:z.string(),nieuwMandaatId:id.nullable()}).strict()).max(20)}).strict();
export type RenewalProposal=z.infer<typeof renewalWorkspace>['voorstellen'][number];
export const publicatieWorkspaceSchema=z.object({ok:z.literal(true),objectId:id,concept:concept.nullable(),relatieOpties:z.array(choice).max(500),accountOpties:z.array(choice).max(500),mediaSelectie:mediaSelectieSchema.optional(),mediaVoorselectie:mediaSelectieSchema.nullable().optional(),kenmerken:commercialFactsSchema.optional(),voorwaarden:agreementDraftSchema.nullable().optional(),mandaat:mandate.optional(),verlenging:renewalWorkspace.optional(),mandaatPartijen:z.array(choice).max(3).optional(),brochureStatus:z.enum(['wachtrij','bezig','gereed','mislukt','vervallen']).nullable().optional()}).strict();
export type PublicatieWorkspace=z.infer<typeof publicatieWorkspaceSchema>&{termsMode?:TypedRuntimeMode};
export type PublicatieWijzigingen=Pick<PublicatieConcept,'niveau'|'inhoud'|'teaser'|'relatieMachtigingen'|'accountMachtigingen'>;
export type PublicatieCommand=
 | MandateRegistration | z.infer<typeof mandateTermination> | z.infer<typeof renewalPrepare> | z.infer<typeof renewalReview> | z.infer<typeof renewalActivate>
 | {actie:'aanmaken'}
 | {actie:'aanmaken_standaard';inhoud:PublicatieInhoud;kenmerken:CommercialFacts;mediaVoorselectie?:MediaSelectieItem[]}
 | {actie:'opslaan';id:string;expectedRevision:number;wijzigingen:PublicatieWijzigingen}
 | {actie:'opslaan_geheel';id:string;expectedRevision:number;wijzigingen:PublicatieWijzigingen;kenmerken:CommercialFacts;voorwaarden?:AgreementDraft;media?:{selectie:MediaSelectieItem[];beoordeeld:true}}
 | {actie:'opslaan_kenmerken';id:string;expectedRevision:number;kenmerken:CommercialFacts}
 | {actie:'opslaan_media';id:string;expectedRevision:number;selectie:MediaSelectieItem[];beoordeeld:true}
 | {actie:'toestemming_koppelen';id:string;expectedRevision:number}
 | {actie:'publiceren';id:string;expectedRevision:number;expectedConfigRevision?:number}
 | {actie:'pauzeren'|'archiveren';id:string;expectedRevision:number};
const mutation={id,expectedRevision:z.number().int().min(0).max(2147483644)};
const wijzigingen=z.object({niveau:level,inhoud:content,teaser:teaser.nullable(),relatieMachtigingen:z.array(id).max(500),accountMachtigingen:z.array(id).max(500)}).strict();
const media=z.object({selectie:mediaSelectieSchema,beoordeeld:z.literal(true)}).strict();
export const publicatieRequestSchema=z.discriminatedUnion('actie',[
 z.object({objectId:id,actie:z.literal('lezen')}).strict(),
 mandateRegistration.extend({objectId:id}),mandateTermination.extend({objectId:id}),renewalPrepare.extend({objectId:id}),renewalReview.extend({objectId:id}),renewalActivate.extend({objectId:id}),
 z.object({objectId:id,actie:z.literal('aanmaken')}).strict(),
 z.object({objectId:id,actie:z.literal('aanmaken_standaard'),inhoud:content,kenmerken:commercialFactsSchema,mediaVoorselectie:mediaSelectieSchema.optional()}).strict(),
 z.object({objectId:id,actie:z.literal('opslaan'),...mutation,wijzigingen}).strict(),
 z.object({objectId:id,actie:z.literal('opslaan_geheel'),...mutation,wijzigingen,kenmerken:commercialFactsSchema,voorwaarden:agreementDraftSchema.optional(),media:media.optional()}).strict(),
 z.object({objectId:id,actie:z.literal('opslaan_kenmerken'),...mutation,kenmerken:commercialFactsSchema}).strict(),
 z.object({objectId:id,actie:z.literal('opslaan_media'),...mutation,...media.shape}).strict(),
 z.object({objectId:id,actie:z.literal('toestemming_koppelen'),...mutation}).strict(),
 z.object({objectId:id,actie:z.literal('publiceren'),...mutation,expectedConfigRevision:z.number().int().positive().max(2147483646).optional()}).strict(),
 z.object({objectId:id,actie:z.literal('pauzeren'),...mutation}).strict(),
 z.object({objectId:id,actie:z.literal('archiveren'),...mutation}).strict()
]);
export type PublicatieRequest=z.infer<typeof publicatieRequestSchema>;
const endpoint='/api/internal/connect/publicatie';
/** Internal-only API contract. No fallback to mock data or direct database writes.
 * Backend must validate CRM bearer, object scope, role, consent and revision. */
export function maakConnectPublicatieClient(getToken:()=>Promise<string|null>,send:typeof fetch=fetch){
 async function request(objectId:string,command:PublicatieCommand|{actie:'lezen'},signal?:AbortSignal):Promise<PublicatieWorkspace>{
  if(!id.safeParse(objectId).success)throw new Error('Ongeldig object');
  const token=await getToken();
  if(!token)throw new Error('Geen interne sessie');
  const response=await send(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify({objectId,...command}),credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(!response.ok||!response.headers.get('Content-Type')?.includes('application/json'))throw new Error('Publicatiebeheer niet beschikbaar');
  const parsed:PublicatieWorkspace=publicatieWorkspaceSchema.parse(await response.json());
  const mode=readTypedRuntimeMode(response.headers.get(TYPED_RUNTIME_MODE_HEADER));if(mode)parsed.termsMode=mode;
  if(parsed.objectId!==objectId||(parsed.concept&&parsed.concept.objectId!==objectId))throw new Error('Objectkoppeling ongeldig');
  if(command.actie==='mandaat_registreren'){if((parsed.mandaat?.status!=='akkoord'&&parsed.mandaat?.status!=='actief')||parsed.mandaat.id===command.expectedMandate||(parsed.mandaat.startwijze??'publicatie')!==(command.startwijze??'publicatie')||parsed.mandaat.dagen!==command.dagen||parsed.mandaat.vorm!==command.vorm||parsed.mandaat.nawerkingMaanden!==command.nawerkingMaanden)throw Error('Mandaat niet bevestigd');return parsed;}
  if(command.actie==='mandaat_opzeggen'){if(parsed.mandaat?.status!=='opgezegd'||parsed.mandaat.id!==command.expectedMandate||parsed.concept?.status==='gepubliceerd')throw Error('Opzegging niet bevestigd');return parsed;}
  if(command.actie==='mandaat_verlenging_voorbereiden'){
   const p=parsed.verlenging?.voorstellen.find(p=>p.predecessorId===command.expectedMandate&&p.contactId===command.contactId&&p.voorwaarden.dagen===command.dagen&&['voorbereid','gecontroleerd'].includes(p.status));
   if(!p||p.voorwaarden.startwijze!==(command.startdatum?'handmatig':'aansluitend')||(command.startdatum&&new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(p.voorwaarden.start))!==command.startdatum))throw Error('Verlengingsvoorstel niet bevestigd');return parsed;
  }
  if(command.actie==='mandaat_verlenging_beoordelen'||command.actie==='mandaat_verlenging_activeren'){
   const p=parsed.verlenging?.voorstellen.find(p=>p.id===command.proposalId&&p.hash===command.hash);
   if(!p||p.status!==(command.actie==='mandaat_verlenging_beoordelen'?'gecontroleerd':'geactiveerd'))throw Error('Verlenging niet bevestigd');
   if(command.actie==='mandaat_verlenging_activeren'&&(!p.nieuwMandaatId||!parsed.mandaat||parsed.mandaat.status!=='actief'||parsed.mandaat.id!==p.nieuwMandaatId||parsed.concept?.status==='gepubliceerd'))throw Error('Activering niet bevestigd');
   return parsed;
  }
  if(command.actie!=='lezen'){
   if(!parsed.concept)throw new Error('Opdracht niet bevestigd');
   if(command.actie==='aanmaken'){if(parsed.concept.revision!==0||parsed.concept.status!=='concept')throw new Error('Onverwachte publicatiestatus');}
   else if(command.actie==='aanmaken_standaard'){
    if(parsed.concept.revision!==2||parsed.concept.status!=='concept'||!parsed.kenmerken||JSON.stringify(parsed.concept.inhoud)!==JSON.stringify(content.parse(command.inhoud))||JSON.stringify(parsed.kenmerken)!==JSON.stringify(commercialFactsSchema.parse(command.kenmerken)))throw new Error('Standaardconcept niet bevestigd');
    if(command.mediaVoorselectie?.length&&JSON.stringify(parsed.mediaVoorselectie)!==JSON.stringify(mediaSelectieSchema.parse(command.mediaVoorselectie)))throw new Error('Voorselectie niet bevestigd');
   }else {
    if(parsed.concept.id!==command.id||parsed.concept.revision!==command.expectedRevision+(command.actie==='opslaan_geheel'?(command.media?3:2):1))throw new Error('Versie niet bevestigd');
    const expected=command.actie==='publiceren'?'gepubliceerd':command.actie==='pauzeren'?'gepauzeerd':command.actie==='archiveren'?'gearchiveerd':null;
    if(command.actie==='toestemming_koppelen'&&!parsed.concept.verkoperToestemmingVersie)throw new Error('Toestemming niet bevestigd');
    if(expected&&parsed.concept.status!==expected)throw new Error('Status niet bevestigd');
    if(command.actie==='opslaan_geheel'&&(!parsed.kenmerken||JSON.stringify(parsed.kenmerken)!==JSON.stringify(commercialFactsSchema.parse(command.kenmerken))||JSON.stringify(parsed.concept.inhoud)!==JSON.stringify(content.parse(command.wijzigingen.inhoud))||parsed.concept.niveau!==command.wijzigingen.niveau||(command.media&&(!parsed.mediaSelectie||JSON.stringify(parsed.mediaSelectie)!==JSON.stringify(mediaSelectieSchema.parse(command.media.selectie))))))throw new Error('Geheel niet bevestigd');
    if(command.actie==='opslaan_geheel'&&command.voorwaarden&&JSON.stringify(parsed.voorwaarden)!==JSON.stringify(agreementDraftSchema.parse(command.voorwaarden)))throw new Error('Voorwaarden niet bevestigd');
    if(command.actie==='opslaan_kenmerken'&&(!parsed.kenmerken||JSON.stringify(parsed.kenmerken)!==JSON.stringify(commercialFactsSchema.parse(command.kenmerken))))throw new Error('Kenmerken niet bevestigd');
    if((command.actie==='opslaan_media'||(command.actie==='opslaan_geheel'&&command.media))&&parsed.mediaVoorselectie!=null)throw new Error('Mediabeoordeling niet bevestigd');
    if(command.actie==='opslaan_media'&&(!parsed.mediaSelectie||JSON.stringify(parsed.mediaSelectie)!==JSON.stringify(mediaSelectieSchema.parse(command.selectie))))throw new Error('Mediaselectie niet bevestigd');
   }
  }
  return parsed;
 }
 return {lees:(objectId:string,signal?:AbortSignal)=>request(objectId,{actie:'lezen'},signal),
  voerUit:(objectId:string,command:PublicatieCommand,signal?:AbortSignal)=>request(objectId,command,signal)};
}
