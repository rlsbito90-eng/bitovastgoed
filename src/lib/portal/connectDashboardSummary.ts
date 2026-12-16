import {z} from 'zod';
const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const dashboardSummary=z.object({
 investors:count,investorsApproved:count,investorsPending:count,investorsActive:count,
 sellers:count,sellersApproved:count,sellersPending:count,sellersActive:count,
 objects:count,objectsDraft:count,objectsPublished:count,objectsPaused:count,objectsArchived:count,
 intakes:count,messages:count,interest:count,viewings:count,bids:count,legal:count
}).strict().refine(v=>v.investorsApproved+v.investorsPending<=v.investors&&v.investorsActive<=v.investorsApproved&&v.sellersApproved<=v.sellers&&v.sellersPending<=v.sellers&&v.sellersActive<=v.sellersApproved&&v.objects===v.objectsDraft+v.objectsPublished+v.objectsPaused+v.objectsArchived,'Inconsistent dashboard counts');
export type DashboardSummary=z.infer<typeof dashboardSummary>;
