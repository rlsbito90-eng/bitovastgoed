import {z} from 'zod';
const id=z.string().uuid();
export const registrationProofRef=z.object({bewijs:id,ndaBewijs:id,datum:z.string().datetime({offset:true}),termsVersion:z.number().int().positive(),privacyVersion:z.number().int().positive()}).strict().refine(r=>r.bewijs!==r.ndaBewijs);
export const registrationProofRefs=z.array(registrationProofRef).max(25).refine(rows=>new Set(rows.map(r=>r.bewijs)).size===rows.length);
export type RegistrationProofRef=z.infer<typeof registrationProofRef>;
