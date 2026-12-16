import {dashboardDrillMetric} from './connectDashboardSummary';
export const CONNECT_SECTIONS=[
 {id:'overzicht',label:'Overzicht',description:'Centrale werkruimte',scope:'none',access:'any'},
 {id:'publicaties',label:'Publicaties',description:'Concepten, aanbod en documenten',scope:'object',access:'publication'},
 {id:'investeerders',label:'Investeerders',description:'Accounts, registraties en toegang',scope:'none',access:'accounts'},
 {id:'verkopers',label:'Verkopers',description:'Registraties, vastgoedaanmeldingen en verkoopdossiers',scope:'none',access:'seller'},
 {id:'reacties',label:'Commerciële reacties',description:'Interesse, bezichtigingen en biedingen',scope:'object',access:'publication'},
 {id:'mandaten',label:'Verkopersmandaten',description:'Mandaten, bewijs en verlenging',scope:'object',access:'publication'},
 {id:'akkoorden',label:'Akkoorden',description:'Akkoordhistorie per object of relatie',scope:'agreement',access:'any'},
 {id:'documenten',label:'Documenten & voorwaarden',description:'Templates, beoordeling en versies',scope:'none',access:'templates'},
 {id:'instellingen',label:'Instellingen',description:'Platformgrenzen en beheer',scope:'none',access:'admin'},
] as const;
export type ConnectSection=typeof CONNECT_SECTIONS[number]['id'];
export type ConnectAccess={publication:boolean;accounts:boolean;templates:boolean;admin:boolean;seller?:boolean};
export const CONNECT_NAVIGATION_V2=import.meta.env.VITE_CONNECT_NAVIGATION_V2_ENABLED==='true';
export function connectAccess(auth:{loading:boolean;heeftToegang:boolean;isAdmin:boolean;user:unknown},offline:boolean,flags:{navigation:boolean;publication:boolean;accounts:boolean;templates:boolean;seller?:boolean}={navigation:CONNECT_NAVIGATION_V2,publication:import.meta.env.VITE_CONNECT_PUBLICATIE_ENABLED==='true',accounts:import.meta.env.VITE_CONNECT_ACCOUNT_ADMIN_ENABLED==='true',templates:import.meta.env.VITE_CONNECT_TEMPLATES_ENABLED==='true',seller:import.meta.env.VITE_CONNECT_SELLER_REVIEW_ENABLED==='true'}):ConnectAccess{
 const enabled=flags.navigation&&!offline&&!auth.loading&&auth.heeftToegang&&!!auth.user;
 const publication=enabled&&flags.publication,accounts=enabled&&auth.isAdmin&&flags.accounts,templates=enabled&&auth.isAdmin&&flags.templates;
 const admin=enabled&&auth.isAdmin&&(publication||accounts||templates);
 return {publication,accounts,templates,admin,seller:admin&&flags.seller===true};
}
export function connectSections(a:ConnectAccess){const any=a.publication||a.accounts||a.templates;return CONNECT_SECTIONS.filter(s=>s.id==='akkoorden'?a.publication||a.templates:s.access==='any'?any:!!a[s.access]);}
export const isConnectPath=(path:string)=>path==='/connect'||path.startsWith('/connect/');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function connectScope(search:string){
 const p=new URLSearchParams(search);const id=(key:string)=>{const a=p.getAll(key);return a.length===1&&uuid.test(a[0])?a[0]:null};
 return {objectId:id('object'),relationId:id('relatie'),agreementMode:p.get('scope')==='relatie'?'relatie' as const:'object' as const};
}
export function connectHref(section:ConnectSection,scope:{objectId?:string|null;relationId?:string|null;agreementMode?:'object'|'relatie';search?:string}={}){
 const q=new URLSearchParams();const def=CONNECT_SECTIONS.find(s=>s.id===section)!;
 if((def.scope==='object'||def.scope==='agreement')&&scope.objectId&&uuid.test(scope.objectId))q.set('object',scope.objectId);
 if(def.scope==='agreement'&&scope.relationId&&uuid.test(scope.relationId))q.set('relatie',scope.relationId);
 if(def.scope==='agreement'&&scope.agreementMode==='relatie')q.set('scope','relatie');
 if(['publicaties','reacties','documenten'].includes(section)){const p=new URLSearchParams(scope.search),values=p.getAll('dashboardFilter'),m=dashboardDrillMetric.safeParse(values.length===1?values[0]:null);if(m.success&&(section==='publicaties'?m.data.startsWith('objects'):section==='reacties'?['interest','viewings','bids'].includes(m.data):m.data==='legal'))q.set('dashboardFilter',m.data);if(section==='documenten'){const keys=p.getAll('template');if(keys.length===1&&/^[a-z][a-z0-9_]{0,79}$/.test(keys[0]))q.set('template',keys[0]);}}
 if(section==='reacties'){const p=new URLSearchParams(scope.search);const reaction=p.get('connectReactie');if(reaction&&['interesse','bezichtiging','bod'].includes(reaction))q.set('connectReactie',reaction);if(p.get('connectZonderTaak')==='1')q.set('connectZonderTaak','1');if(p.getAll('connectOpen').length===1&&p.get('connectOpen')==='1')q.set('connectOpen','1');}
 if(section==='investeerders'){const p=new URLSearchParams(scope.search),values=p.getAll('accountStatus');if(values.length===1&&['alle','in_beoordeling','goedgekeurd','afgewezen','opgeschort','ingetrokken'].includes(values[0]))q.set('accountStatus',values[0]);}
 if(section==='verkopers'){const p=new URLSearchParams(scope.search);const sellerFilters=p.getAll('sellerFilter');if(sellerFilters.length===1&&['pending','approved'].includes(sellerFilters[0])&&p.get('berichten')!=='1'&&p.get('aanmeldingen')!=='1')q.set('sellerFilter',sellerFilters[0]);if(p.getAll('aanmeldingen').length===1&&p.get('aanmeldingen')==='1'){q.set('aanmeldingen','1');if(p.getAll('pending').length===1&&p.get('pending')==='1')q.set('pending','1');}else if(p.getAll('berichten').length===1&&p.get('berichten')==='1'){q.set('berichten','1');if(p.getAll('reply').length===1&&p.get('reply')==='1')q.set('reply','1');const ids=p.getAll('gesprek');if(ids.length===1&&uuid.test(ids[0]))q.set('gesprek',ids[0]);}}
 return '/connect/'+section+(q.size?'?'+q.toString():'');
}
export function connectSection(path:string):ConnectSection|null{if(path==='/connect'||path==='/connect/')return 'overzicht';return CONNECT_SECTIONS.find(s=>path==='/connect/'+s.id)?.id??null;}
