import {z} from 'zod';
import type {BrokerageChoice} from '@/components/pipeline/BrokerageRegister';
const id=z.string().uuid();
const rows=z.array(z.object({id,verkoper_relatie_id:id.nullable(),eigenaar_relatie_id:id.nullable(),is_archived:z.boolean(),soft_deleted_at:z.null()}).strict()).length(1);
export const ROLE_SELLER_COLUMNS='id,verkoper_relatie_id,eigenaar_relatie_id,is_archived,soft_deleted_at';
/** Only current RLS-scoped object row and independently loaded active directory.
 * No general relation search, owner inference, or datastore fallback. */
export function roleSellerChoices(raw:unknown,objectId:string,relations:readonly BrokerageChoice[]){
 const [row]=rows.parse(raw);
 if(row.id!==objectId)throw Error('Onjuiste objectkoppeling');
 const sellers=new Set([row.verkoper_relatie_id,row.eigenaar_relatie_id].filter(Boolean));
 return {archived:row.is_archived,sellers:relations.filter(r=>sellers.has(r.id))};
}
