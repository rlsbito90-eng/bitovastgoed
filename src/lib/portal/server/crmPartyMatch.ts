import type {OnboardingParty} from '../../../../portal/onboardingContract';
/** Map the existing CRM source fields, without changing them or inferring authority. */
export type CrmPartySource={bedrijfsnaam:string;kvk_nummer:string|null;vestigingsadres:string|null;vestigingspostcode:string|null;vestigingsplaats:string|null;vestigingsland:string|null;soft_deleted_at:string|null};
export type CrmContactSource={naam:string;email:string|null;relatie_id:string};
const normalize=(s:string|null|undefined)=>(s??'').normalize('NFC').trim().replace(/\s+/g,' ');
export function normalizedEmail(email:string|null|undefined){const e=normalize(email).toLowerCase();return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)&&e.length<=254?e:null;}
export function compareCrmParty(party:OnboardingParty,relation:CrmPartySource,contact:CrmContactSource,relationId:string,verifiedEmail:string|null){
 const address=[relation.vestigingsadres,relation.vestigingspostcode,relation.vestigingsplaats].map(normalize);
 const expected={naam:normalize(relation.bedrijfsnaam),adres:address.join(' '),land:normalize(relation.vestigingsland),registratienummer:normalize(relation.kvk_nummer),vertegenwoordiger:normalize(contact.naam)};
 const missing=Object.entries(expected).filter(([key,value])=>!value||(key==='adres'&&address.some(x=>!x))).map(([key])=>key);
 const differences=(Object.keys(expected) as (keyof OnboardingParty)[]).filter(key=>normalize(expected[key])!==normalize(party[key]));
 const email=normalizedEmail(verifiedEmail),crmEmail=normalizedEmail(contact.email);
 return {eligible:relation.soft_deleted_at===null&&contact.relatie_id===relationId&&!!email&&email===crmEmail&&missing.length===0&&differences.length===0,missing,differences,emailMatches:!!email&&email===crmEmail};
}
