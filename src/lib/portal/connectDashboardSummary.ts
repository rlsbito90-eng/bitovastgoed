import {z} from 'zod';
const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const dashboardSummary=z.object({
 investors:count,investorsApproved:count,investorsPending:count,investorsActive:count,
 sellers:count,sellersApproved:count,sellersPending:count,sellersActive:count,
 objects:count,objectsDraft:count,objectsPublished:count,objectsPaused:count,objectsArchived:count,
 intakes:count,messages:count,interest:count,viewings:count,bids:count,legal:count
}).strict().refine(v=>v.investorsApproved+v.investorsPending<=v.investors&&v.investorsActive<=v.investorsApproved&&v.sellersApproved<=v.sellers&&v.sellersPending<=v.sellers&&v.sellersActive<=v.sellersApproved&&v.objects===v.objectsDraft+v.objectsPublished+v.objectsPaused+v.objectsArchived,'Inconsistent dashboard counts');
export type DashboardSummary=z.infer<typeof dashboardSummary>;

export const dashboardDrillMetric=z.enum(['objects','objectsDraft','objectsPublished','objectsPaused','objectsArchived','interest','viewings','bids','legal']);
export type DashboardDrillMetric=z.infer<typeof dashboardDrillMetric>;
const drillKey=z.string().regex(/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z][a-z0-9_]{0,79})$/);
const validKey=(metric:DashboardDrillMetric,key:string)=>metric==='legal'?/^[a-z][a-z0-9_]{0,79}$/.test(key):/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key);
export const dashboardDrillCommand=z.object({actie:z.literal('dashboard_selectie'),metric:dashboardDrillMetric,cursor:drillKey.nullable()}).strict().refine(v=>v.cursor===null||validKey(v.metric,v.cursor));
export const dashboardDrillPage=z.object({metric:dashboardDrillMetric,items:z.array(z.object({key:drillKey,count:count.positive()}).strict()).max(100),nextCursor:drillKey.nullable()}).strict().refine(v=>v.items.every((r,i)=>validKey(v.metric,r.key)&&(i===0||v.items[i-1].key<r.key))&&(v.nextCursor===null||(v.items.length===100&&v.items.at(-1)?.key===v.nextCursor)));
export type DashboardDrillPage=z.infer<typeof dashboardDrillPage>;
