/** Last preflight for task pushes; transport already in flight cannot be recalled. */
export function taskCurrentDeliveryDecision(event:any,current:any,task:any,now:number):'send'|'defer'|'cancel'{
 if(!current||!task||current.resolved_at||current.dismissed_at||
    current.source_type!=='taak'||current.source_id!==task.id||current.user_id!==task.owner_user_id||
    task.soft_deleted_at||['afgerond','geannuleerd'].includes(task.status))return 'cancel';
 if(event.id!==current.id||event.user_id!==current.user_id||event.occurrence_key!==current.occurrence_key||
    event.scheduled_at!==current.scheduled_at)return 'defer';
 if(current.scheduled_at&&(!Number.isFinite(Date.parse(current.scheduled_at))||Date.parse(current.scheduled_at)>now))return 'defer';
 return 'send';
}
