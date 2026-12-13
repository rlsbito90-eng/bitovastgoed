import {z} from 'zod';
// Strict, minimal seller-visible projection. Never include buyer identity, CRM IDs,
// internal notes, or private documents. This is a review contract, not an active route.
export const sellerDossier=z.object({
 id:z.string().uuid(),titel:z.string().trim().min(1).max(160),regio:z.string().trim().min(1).max(100),
 vraagprijs:z.number().int().positive().max(10000000000).nullable(),
 status:z.enum(['in_voorbereiding','gepubliceerd','in_onderhandeling','afgerond']),
 interesse:z.number().int().min(0).max(100000),bezichtigingen:z.number().int().min(0).max(100000),
 biedingen:z.array(z.object({referentie:z.string().regex(/^B-[0-9]{1,6}$/),bedrag:z.number().int().positive().max(10000000000),status:z.enum(['indicatief','definitief','ingetrokken','afgewezen','geaccepteerd'])}).strict()).max(100),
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
