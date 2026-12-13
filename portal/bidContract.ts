import {z} from 'zod';
import {buyerConditions} from './buyerConditions';
const id=z.string().uuid();
export const bidDraftSchema=z.object({bedrag:z.number().int().min(1).max(1000000000),karakter:z.enum(['indicatief','formeel']),kosten:z.enum(['kk','von','nader']),financiering:z.enum(['geen','ja','nader_te_bepalen']),dd:z.enum(['geen','ja','nader_te_bepalen']),geldigTot:z.iso.date(),levering:z.iso.date().nullable(),voorwaarden:z.string().trim().max(1200),extraVoorwaarden:buyerConditions.optional()}).strict();
export type BidDraft=z.infer<typeof bidDraftSchema>;
export const bidTarget={id,revision:z.number().int().positive().max(2147483647)};
export const bidStatusRequest=z.object({actie:z.literal('bod_status'),...bidTarget}).strict();
export const bidSubmitRequest=z.object({actie:z.literal('bod'),...bidTarget,requestId:id,bod:bidDraftSchema,bevestigd:z.literal(true)}).strict();
export const bidResponse=z.object({ok:z.literal(true),...bidTarget,status:z.enum(['toegestaan','fee_verplicht']),vandaag:z.iso.date(),gestructureerdeVoorwaarden:z.literal(true).optional(),bewijs:id.nullable(),bod:bidDraftSchema.nullable()}).strict().refine(r=>Boolean(r.bewijs)===Boolean(r.bod)&&!(r.status==='fee_verplicht'&&r.bewijs));
export type BidResponse=z.infer<typeof bidResponse>;
export function leesBodbedrag(s:string){const n=s.trim();if(!/^(?:[1-9][0-9]*|[1-9][0-9]{0,2}(?:\.[0-9]{3})+)$/.test(n))return null;const v=Number(n.replace(/\./g,''));return Number.isSafeInteger(v)&&v<=1000000000?v:null;}
