// Reuse the legacy restricted-login V1 source in a SERIALIZABLE transaction.
// Assemble the SAME V2 envelope as the HTTPS source without bypassing its
// authenticator-only contract or giving the runtime a service-role key.
import type {RuntimeConnection} from './matchingRuntimeDatabase';
import {decodeExtendedMatchingSource} from './matchingExtendedHttpsSource';
export async function loadV2RuntimeSource(db:RuntimeConnection,base:unknown,id:string){
 const rows=await db.query(`SELECT jsonb_build_object(
 'schema','bito-matching-extended-source-v2','base',$2::jsonb,
 'object_extra',jsonb_build_object('id',o.id,'bouwjaar',o.bouwjaar,'oppervlakte',o.oppervlakte,'oppervlakte_gbo',o.oppervlakte_gbo,'oppervlakte_bvo',o.oppervlakte_bvo,'oppervlakte_vvo',o.oppervlakte_vvo,'energielabel_v2',o.energielabel_v2,'verhuurstatus',o.verhuurstatus,'leegstand_pct',o.leegstand_pct),
 'profile_extra',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'relatie_id',p.relatie_id,'status',p.status,'bouwjaar_min',p.bouwjaar_min,'bouwjaar_max',p.bouwjaar_max,'oppervlakte_min',p.oppervlakte_min,'oppervlakte_max',p.oppervlakte_max,'energielabel_min',p.energielabel_min,'verhuur_voorkeur',p.verhuur_voorkeur,'leegstand_max_pct',p.leegstand_max_pct,'walt_min',p.walt_min) ORDER BY v.ord),'[]'::jsonb) FROM jsonb_array_elements($2::jsonb->'profiles') WITH ORDINALITY AS v(item,ord) JOIN public.zoekprofielen p ON p.id=(v.item->>'id')::uuid AND p.relatie_id=(v.item->>'relatie_id')::uuid AND p.status::text=v.item->>'status'),
 'area_basis',NULL,'criteria_confirmation',NULL) AS source
 FROM public.objecten o WHERE o.id=$1::uuid AND o.soft_deleted_at IS NULL`,[id,JSON.stringify(base)]);
 if(rows.rows.length!==1)throw Error('source unavailable');
 const raw=rows.rows[0].source;
 if(new TextEncoder().encode(JSON.stringify(raw)).byteLength>8388608)throw Error('source too large');
 decodeExtendedMatchingSource(raw,id);
 return raw;
}
