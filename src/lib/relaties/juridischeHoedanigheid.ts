import {z} from 'zod';
export const juridischeHoedanigheidSchema=z.enum(['onderneming','natuurlijk_persoon_zakelijk','consument']);
export type JuridischeHoedanigheid=z.infer<typeof juridischeHoedanigheidSchema>;
export const juridischeHoedanigheidLabels:Record<JuridischeHoedanigheid,string>={onderneming:'Onderneming / organisatie',natuurlijk_persoon_zakelijk:'Natuurlijke persoon – zakelijk handelend',consument:'Natuurlijke persoon – privé handelend'};
export function leesJuridischeHoedanigheid(v:unknown):JuridischeHoedanigheid|null|undefined{
 if(v===undefined)return undefined;
 const r=juridischeHoedanigheidSchema.safeParse(v);
 return r.success?r.data:null;
}
export function schrijfJuridischeHoedanigheid(v:unknown):JuridischeHoedanigheid|null|undefined{
 if(v===undefined)return undefined;
 if(v===null||v==='')return null;
 return juridischeHoedanigheidSchema.parse(v);
}
export function voorstelJuridischeHoedanigheid(p:{juridische_hoedanigheid?:JuridischeHoedanigheid|null;bedrijfsnaam:string}):JuridischeHoedanigheid|''{
 // A stored preference is a proposed transaction capacity, not legal evidence.
 // A company name suggests a business party only; never infer private/consumer status.
 return p.juridische_hoedanigheid??(p.bedrijfsnaam.trim()?'onderneming':'');
}
