import {z} from 'zod';
// Strict, minimal seller-visible projection. Never include buyer identity, CRM IDs,
// internal notes, or private documents. This is a review contract, not an active route.
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);
const condition=z.enum(['geen','ja','onbekend','nader_te_bepalen']).nullable();
const conditionOutcome=z.enum(['open','vervuld','vervallen','niet_voldaan']).nullable();
export const sellerCondition=z.object({type:z.enum(['bezichtiging','bouwkundige_keuring','technisch_onderzoek','bodemonderzoek','juridisch_onderzoek','fiscaal_onderzoek','taxatie','vergunning','bestemmingswijziging','lege_oplevering','behoud_huur','interne_goedkeuring','verkoop_ander_vastgoed','overig']),karakter:z.enum(['onbekend','voorbehoud','transactiebepaling']),deadline:date.nullable(),juridischKarakter:z.enum(['ontbindend','opschortend','niet_vastgesteld']).optional(),toelichting:z.string().trim().min(1).max(1000).nullable(),afhandeling:conditionOutcome.optional()}).strict();
export const sellerBidDetails=z.object({
 karakter:z.enum(['indicatief','formeel']),
 processtatus:z.enum(['ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd','afgewezen','ingetrokken','verlopen']),
 bieddatum:date.nullable(),geldigTot:date.nullable(),geldigTotTijd:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
 levering:date.nullable(),financiering:condition,dd:condition,prijsconditie:z.enum(['k.k.','v.o.n.']).nullable(),
 aanvullendeVoorwaarden:z.array(sellerCondition).max(30).nullable().optional(),waarborgsom:z.object({bedrag:z.number().int().min(0).max(10000000000).nullable(),percentage:z.number().min(0).max(100).nullable()}).strict().optional()
}).strict().refine(v=>!v.geldigTotTijd||!!v.geldigTot,'Deadline time requires date');
export const sellerBid=z.object({referentie:z.string().regex(/^B-[0-9]{1,6}$/),bedrag:z.number().int().positive().max(10000000000),status:z.enum(['indicatief','definitief','formeel','ingetrokken','afgewezen','geaccepteerd','verlopen']),details:sellerBidDetails.optional()}).strict();
export type SellerBid=z.infer<typeof sellerBid>;
export const sellerDossier=z.object({
 id:z.string().uuid(),titel:z.string().trim().min(1).max(160),regio:z.string().trim().min(1).max(100),
 vraagprijs:z.number().int().positive().max(10000000000).nullable(),
 status:z.enum(['in_voorbereiding','gepubliceerd','in_onderhandeling','afgerond']),
 interesse:z.number().int().min(0).max(100000),bezichtigingen:z.number().int().min(0).max(100000),
 biedingen:z.array(sellerBid).max(100),
 documenten:z.array(z.object({titel:z.string().trim().min(1).max(120),status:z.enum(['ontvangen','in_beoordeling','vrijgegeven','ontbreekt'])}).strict()).max(50)
}).strict();
export const sellerUpdate=z.object({id:z.string().uuid(),titel:z.string().trim().min(1).max(100),tekst:z.string().trim().min(1).max(1000),datum:z.string().datetime()}).strict();
export const sellerPhoto=z.object({id:z.string().uuid(),titel:z.string().trim().min(1).max(160),mime:z.enum(['image/jpeg','image/png','image/webp']),bytes:z.number().int().min(1).max(20*1024*1024),hoofdfoto:z.boolean()}).strict();
export const sellerPhotos=z.array(sellerPhoto).max(40).superRefine((v,c)=>{if(new Set(v.map(p=>p.id)).size!==v.length||v.filter(p=>p.hoofdfoto).length>1)c.addIssue({code:'custom',message:'Invalid photo manifest'})});
export type SellerPhoto=z.infer<typeof sellerPhoto>;
export const sellerVisibleDossier=sellerDossier.extend({fotos:sellerPhotos.optional(),updates:z.array(sellerUpdate).max(50).optional()});
export const sellerDashboard=z.object({items:z.array(sellerVisibleDossier).max(100)}).strict().superRefine((v,ctx)=>{if(new Set(v.items.map(i=>i.id)).size!==v.items.length)ctx.addIssue({code:'custom',message:'Duplicate dossier'})});
export type SellerDashboardData=z.infer<typeof sellerDashboard>;
export type SellerDossier=z.infer<typeof sellerVisibleDossier>;
export type SellerUpdate=z.infer<typeof sellerUpdate>;
