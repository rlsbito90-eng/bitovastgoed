// Review-only entry. The actual production bundle never includes the probe.
import {makeProductionExternalEntry} from './production-server';
import {externalEdgeReview} from '../portal-server/external-edge-review.mjs';
const closed=makeProductionExternalEntry(process.env,async()=>null);
export const fetchConnectPreview=(r:Request)=>externalEdgeReview(process.env,r)??closed(r);
