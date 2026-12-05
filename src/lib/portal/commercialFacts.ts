import {z} from 'zod';
const opt=(n:number)=>z.string().trim().min(1).max(n).nullable();
export const commercialFactsSchema=z.object({
 oppervlakteType:z.enum(['BVO','VVO','GO','perceel']).nullable(),huurgrondslag:z.enum(['contractueel','feitelijk ontvangen','indicatief']).nullable(),
 prijsconditie:z.enum(['k.k.','v.o.n.']).nullable(),peildatum:z.iso.date().nullable(),adres:opt(200),bouwjaar:z.number().int().min(1000).max(2100).nullable(),energielabel:opt(10),aantalEenheden:z.number().int().min(1).max(100000).nullable(),
 rendementsbasisBevestigd:z.boolean(),bestemming:opt(200),vergunningstatus:opt(200),transactievoorwaarden:opt(2000)
}).strict();
export type CommercialFacts=z.infer<typeof commercialFactsSchema>;
