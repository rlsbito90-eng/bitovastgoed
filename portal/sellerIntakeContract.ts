import {z} from 'zod';
const id=z.string().uuid();
export const intakeTypes=['wonen','winkels','bedrijfshallen','logistiek','industrieel','kantoren','hotels','zorgvastgoed','mixed_use','ontwikkellocatie'] as const;
export const intakeTypeLabels={wonen:'Residentieel vastgoed',winkels:'Winkelvastgoed',bedrijfshallen:'Bedrijfspand / bedrijfsruimte',logistiek:'Logistiek vastgoed',industrieel:'Industrieel vastgoed',kantoren:'Kantoorvastgoed',hotels:'Hotelvastgoed',zorgvastgoed:'Zorgvastgoed',mixed_use:'Gemengd vastgoed',ontwikkellocatie:'Ontwikkellocatie'} as const;
export const intakePerson=z.object({naam:z.string().trim().min(1).max(160),bedrijf:z.string().trim().max(160).nullable(),telefoon:z.string().trim().max(40).nullable()}).strict();
export const intakeDraft=z.object({
 titel:z.string().trim().min(1).max(160),adres:z.string().trim().min(3).max(160),postcode:z.string().trim().regex(/^[1-9][0-9]{3} ?[A-Za-z]{2}$/).transform(s=>s.replace(/ /g,'').toUpperCase()),plaats:z.string().trim().min(1).max(100),
 type:z.enum(intakeTypes),vraagprijs:z.number().int().positive().max(10000000000).nullable(),jaarhuur:z.number().int().nonnegative().max(1000000000).nullable(),oppervlakte:z.number().positive().max(10000000).nullable(),
 verhuur:z.enum(['verhuurd','leeg','gedeeltelijk','onbekend']),rol:z.enum(['eigenaar','vertegenwoordiger','aanbieder']),portefeuille:z.boolean(),transformatie:z.boolean(),toelichting:z.string().trim().max(2000),contactgegevens:intakePerson.optional()
}).strict();
export type IntakeDraft=z.infer<typeof intakeDraft>;
export const intakeCommand=z.discriminatedUnion('actie',[z.object({actie:z.literal('lezen')}).strict(),z.object({actie:z.literal('aanmelden'),requestId:id,gegevens:intakeDraft,bevestigd:z.literal(true)}).strict()]);
export const intakeStatus=z.enum(['ontvangen','verwerkt','afgewezen']);
export const intakeReceipt=z.object({ok:z.literal(true),id}).strict();
export const ownIntakes=z.object({items:z.array(z.object({id,titel:z.string().max(160),status:intakeStatus,datum:z.string().datetime()}).strict()).max(50),meer:z.boolean()}).strict();
export type IntakeCommand=z.infer<typeof intakeCommand>;
export type IntakeClient=(cmd:IntakeCommand,signal?:AbortSignal)=>Promise<unknown>;
export const intakeContact=z.object({relatieId:id,contactId:id,relatie:z.string().max(200),contact:z.string().max(200)}).strict();
export const intakeDuplicate=z.object({id,titel:z.string().max(160),archief:z.boolean()}).strict();
export const adminIntakeRow=z.object({id,subject:id,email:z.string().email().max(254),gegevens:intakeDraft,status:intakeStatus,datum:z.string().datetime(),relaties:z.array(intakeContact).max(50),objecten:z.array(intakeDuplicate).max(50),meerMatches:z.boolean(),nieuweRelatieMogelijk:z.boolean().optional(),objectId:id.nullable()}).strict();
export const intakeSummary=z.object({teBeoordelen:z.number().int().nonnegative()}).strict();
export const adminIntakes=z.object({items:z.array(adminIntakeRow).max(50),meer:z.boolean()}).strict();
export function maakSellerIntakeClient(token:()=>Promise<string|null>,send:typeof fetch=fetch):IntakeClient{return async(cmd,signal)=>{
 const t=await token();if(!t||signal?.aborted)throw Error('Geen actuele sessie');
 const r=await send('/api/verkoper/objectaanmelding',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(intakeCommand.parse(cmd)),cache:'no-store',credentials:'same-origin',redirect:'error',signal});
 if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Aanmelding niet beschikbaar');const v=await r.json();return cmd.actie==='lezen'?ownIntakes.parse(v):intakeReceipt.parse(v);
}}
