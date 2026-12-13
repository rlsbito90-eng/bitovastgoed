import type {SellerBid} from './sellerDashboardContract';
export const conditionLabels={bezichtiging:'Positieve bezichtiging',bouwkundige_keuring:'Bouwkundige keuring',technisch_onderzoek:'Technisch onderzoek',bodemonderzoek:'Bodemonderzoek',juridisch_onderzoek:'Juridisch onderzoek',fiscaal_onderzoek:'Fiscaal onderzoek',taxatie:'Taxatie',vergunning:'Vergunning',bestemmingswijziging:'Bestemmingswijziging',lege_oplevering:'Leeg en vrij van huur',behoud_huur:'Behoud huursituatie',interne_goedkeuring:'Interne goedkeuring',verkoop_ander_vastgoed:'Verkoop ander vastgoed',overig:'Overige voorwaarde'} as const;
export const conditionCharacter={onbekend:'Karakter niet vastgesteld',voorbehoud:'Voorbehoud',transactiebepaling:'Transactiebepaling'} as const;
export function omitConditionTexts<T extends {biedingen:SellerBid[]}>(projection:T):T{
 return {...projection,biedingen:projection.biedingen.map(b=>b.details?.aanvullendeVoorwaarden?{...b,details:{...b.details,aanvullendeVoorwaarden:b.details.aanvullendeVoorwaarden.map(c=>({...c,toelichting:null}))}}:b)};
}
export const hasConditionTexts=(p:{biedingen:SellerBid[]})=>p.biedingen.some(b=>b.details?.aanvullendeVoorwaarden?.some(c=>c.toelichting));
