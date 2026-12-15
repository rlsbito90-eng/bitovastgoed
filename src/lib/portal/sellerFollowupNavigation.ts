const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CONNECT_SELLER_REVIEW_ENABLED=import.meta.env.VITE_CONNECT_SELLER_REVIEW_ENABLED==='true';
export function sellerFollowupHref(releaseId?:string|null){return '/connect/instellingen?berichten=1'+(releaseId&&uuid.test(releaseId)?'&gesprek='+releaseId:'')}
export function sellerFollowupTarget(search:string){const q=new URLSearchParams(search),ids=q.getAll('gesprek');return {inbox:q.getAll('berichten').length===1&&q.get('berichten')==='1',releaseId:ids.length===1&&uuid.test(ids[0])?ids[0]:null}}
export function sellerFollowupAllowed(auth:{loading:boolean;heeftToegang:boolean;isAdmin:boolean;user:unknown},offline:boolean,adminAccess:boolean,enabled=CONNECT_SELLER_REVIEW_ENABLED){return enabled&&!offline&&adminAccess&&!auth.loading&&auth.heeftToegang&&auth.isAdmin&&!!auth.user}

export const sellerIntakeHref=()=>'/connect/instellingen?aanmeldingen=1';
export function sellerIntakeTarget(search:string){const q=new URLSearchParams(search);return q.getAll('aanmeldingen').length===1&&q.get('aanmeldingen')==='1'}

export const sellerAccountsHref=()=>'/connect/instellingen?verkopers=1';
export function sellerAccountsTarget(search:string){const q=new URLSearchParams(search);return q.getAll('verkopers').length===1&&q.get('verkopers')==='1'}
