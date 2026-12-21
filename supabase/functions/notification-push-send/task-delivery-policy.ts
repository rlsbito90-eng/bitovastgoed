// Final delivery guard for ordinary CRM tasks. No provider or database access.
export const guardedTaskTypes = new Set([
  'task_reminder', 'task_plan_reminder', 'task_due_today', 'task_overdue', 'high_priority_task',
]);
export function isGuardedTaskEvent(event: any): boolean {
  return event?.source_type === 'taak' && guardedTaskTypes.has(event.event_type);
}
type Decision = {action:'send';ttl:number} | {action:'cancel'|'defer';reason:string};
const cancel=(reason:string):Decision=>({action:'cancel',reason});
const defer=(reason:string):Decision=>({action:'defer',reason});
function localDay(now:number, zone:string):string|null {
  try {
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));
    return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');
  } catch {return null;}
}
function version(v:any):string|null {
  if(typeof v==='number'&&!Number.isSafeInteger(v))return null;
  const n=String(v??'');return /^[1-9][0-9]*$/.test(n)?n:null;
}
export function taskDeliveryDecision(expected:any,event:any,task:any,subscription:any,preference:any,now:number):Decision {
  if(!Number.isFinite(now))return defer('clock_unavailable');
  if(!event||!isGuardedTaskEvent(event)||event.resolved_at||event.dismissed_at||
    event.id!==expected.id||event.user_id!==expected.user_id||event.source_id!==expected.source_id||
    event.event_type!==expected.event_type||event.occurrence_key!==expected.occurrence_key)
    return cancel('inactive_or_changed_task_event');
  if(!subscription||subscription.user_id!==event.user_id||subscription.revoked_at||subscription.push_enabled===false)
    return cancel('inactive_source_or_subscription');
  if(preference?.push_enabled===false)return cancel('push_disabled');
  const preferenceKey=event.event_type==='task_overdue'?'task_overdue_enabled':event.event_type==='high_priority_task'?'high_priority_task_enabled':'task_due_enabled';
  if(preference?.[preferenceKey]===false)return cancel('task_notification_disabled');
  if(!task||task.id!==event.source_id||task.owner_user_id!==event.user_id||task.soft_deleted_at||
    !['open','in_uitvoering','wacht_op_reactie'].includes(task.status))
    return cancel('inactive_task');
  const scheduled=event.scheduled_at==null?null:Date.parse(event.scheduled_at);
  if(scheduled!==null&&!Number.isFinite(scheduled))return cancel('invalid_schedule');
  const key=event.occurrence_key, type=event.event_type, prefix=type+':'+task.id+':';
  if(type==='task_reminder'||type==='task_plan_reminder'){
    const v=version(task.reminder_version);
    if(!v||key!==prefix+'v'+v)return cancel('obsolete_task_version');
    if(scheduled===null)return cancel('invalid_schedule');
    if(type==='task_reminder'){
      const ends=Date.parse(event.metadata?.deadline_at??'');
      if(!task.deadline||!task.deadline_tijd||!['default','custom'].includes(task.reminder_policy)||
        !Number.isFinite(ends)||ends<=now||event.metadata?.deadline!==task.deadline||
        String(event.metadata?.deadline_tijd??'').slice(0,5)!==String(task.deadline_tijd).slice(0,5))
        return cancel('obsolete_deadline');
    }else if(!task.plan_datum||task.plan_reminder_mode==='none'||
      event.metadata?.plan_datum!==task.plan_datum||
      String(event.metadata?.plan_tijd??'').slice(0,5)!==String(task.plan_tijd??'').slice(0,5)||
      event.metadata?.reminder_mode!==task.plan_reminder_mode)
      return cancel('obsolete_work_plan');
  }else if(type==='high_priority_task'){
    if(task.deadline!=null||!['hoog','urgent'].includes(task.prioriteit)||key!=='high_priority_task:'+task.id)
      return cancel('obsolete_priority');
  }else{
    const today=localDay(now,preference?.timezone||'Europe/Amsterdam');
    if(!today)return defer('timezone_unavailable');
    if(type==='task_due_today'&&(task.deadline!==today||task.deadline_tijd!=null||key!==prefix+today+':all-day'))
      return cancel('obsolete_due_today');
    if(type==='task_overdue'&&(!task.deadline||task.deadline>=today||
      key!==prefix+task.deadline+':'+(task.deadline_tijd?String(task.deadline_tijd).slice(0,5):'eod')))
      return cancel('obsolete_overdue');
  }
  if(scheduled!==null&&scheduled>now)return defer('not_due');
  return {action:'send',ttl:event.priority==='kritiek'?86400:21600};
}
// A database CAS gains the lease, and a DB re-read confirms it was not superseded.
// Calling the provider remains separate: no claim => no send.
export async function acquireCurrentDelivery<T>(
  claim:()=>Promise<boolean>, read:()=>Promise<T>, holds:()=>Promise<boolean>,
):Promise<{held:true;current:T}|{held:false}> {
  if(!await claim())return {held:false};
  const current=await read();
  if(!await holds())return {held:false};
  return {held:true,current};
}
