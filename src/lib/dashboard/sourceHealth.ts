/** Exact count of authorized rows, not a count of the returned page. */
export type DashboardSourceStatus='laden'|'klaar'|'onvolledig';
export type DashboardSourceHealth=Record<'objecten'|'taken'|'deals'|'kandidaten'|'contactmomenten'|'zoekprofielen',DashboardSourceStatus>;
export const pendingDashboardSources:DashboardSourceHealth={objecten:'laden',taken:'laden',deals:'laden',kandidaten:'laden',contactmomenten:'laden',zoekprofielen:'laden'};
export function verifiedRows<T>(reply:{data:T[]|null;error?:unknown;count?:number|null}):reply is {data:T[];error?:unknown;count:number}{
 return !reply.error&&Array.isArray(reply.data)&&Number.isSafeInteger(reply.count)&&reply.count===reply.data.length;
}
export function sourceStatus(reply:{data:unknown[]|null;error?:unknown;count?:number|null}):DashboardSourceStatus{
 return verifiedRows(reply)?'klaar':'onvolledig';
}
export function aggregateStatus(...states:DashboardSourceStatus[]):DashboardSourceStatus{
 return states.includes('onvolledig')?'onvolledig':states.every(x=>x==='klaar')?'klaar':'laden';
}
export function planningCoversTasks(tasks:{id:string}[],planning:{id:string}[]){
 const ids=new Set(planning.map(x=>x.id));
 return tasks.every(t=>ids.has(t.id));
}
