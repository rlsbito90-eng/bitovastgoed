// Isolated review-only providers. No auth, network or real CRM data.
export const IS_OFFLINE_PREVIEW=false; // only the isolated review bundle replaces the real module
export const useAuth=()=>({loading:false,heeftToegang:true,isAdmin:true,user:{id:'review-only'}});
export const objectId='33333333-3333-4333-8333-333333333333';
export const relationId='44444444-4444-4444-8444-444444444444';
const data={loading:false,objecten:[{id:objectId,titel:'Voorbeeldobject A · bedrijfsruimte',adres:'Voorbeeldstraat 10',plaats:'Demostad'},{id:'55555555-5555-4555-8555-555555555555',titel:'Voorbeeldobject B · appartementen',adres:'Demolaan 20',plaats:'Demostad'},{id:'66666666-6666-4666-8666-666666666666',titel:'Voorbeeldobject C · kantoor',plaats:'Voorbeeldplaats'}],relaties:[{id:relationId,bedrijfsnaam:'Voorbeeld Beleggingen B.V.'},{id:'77777777-7777-4777-8777-777777777777',bedrijfsnaam:'Demo Ontwikkeling B.V.'}],contactpersonen:[]};
export const useDataStore=()=>data;
