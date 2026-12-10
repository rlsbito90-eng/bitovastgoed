// Commercial defaults are recommendations for solo purchase/sale brokerage,
// public or off-market. Never recalculate saved agreements or grant publicity.
export const commercialFeePresets=[
 {bp:50,label:'Maatwerk',note:'Afwijkende afspraak'},
 {bp:75,label:'Maatwerk',note:'Afwijkende afspraak'},
 {bp:100,label:'Vanaf € 5 mln',note:'Standaard bij zelfstandige bemiddeling vanaf € 5 miljoen'},
 {bp:150,label:'€ 1–5 mln',note:'Standaard vanaf € 1 miljoen tot € 5 miljoen; algemeen uitgangspunt openbaar'},
 {bp:200,label:'Onder € 1 mln',note:'Standaard bij zelfstandige bemiddeling onder € 1 miljoen'},
] as const;
export type CommercialFeeBasisPoint=typeof commercialFeePresets[number]['bp'];
export function suggestedCommercialFeeBp(value:number|null|undefined):CommercialFeeBasisPoint|null{
 if(typeof value!=='number'||!Number.isFinite(value)||value<=0)return null;
 return value<1_000_000?200:value<5_000_000?150:100;
}
