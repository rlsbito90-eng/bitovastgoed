// This staged proof cannot run a real application even if a future runtime
// release record changes. The independent database and auth modules are not
// imported at all. The diagnostic expires and is restricted to the unique URL.
import {closedProductionEdgeReview} from '../portal-server/closed-production-edge.mjs';
export const fetchConnectPreview=async(r:Request)=>closedProductionEdgeReview(process.env,r)??new Response(JSON.stringify({ok:false}),{status:503,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
