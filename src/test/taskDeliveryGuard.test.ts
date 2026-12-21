import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import ts from 'typescript';
import { acquireCurrentDelivery, isGuardedTaskEvent, taskDeliveryDecision as decide } from '../../supabase/functions/notification-push-send/task-delivery-policy';
const now=Date.parse('2026-12-21T11:00:00Z');
const pref={push_enabled:true,timezone:'Europe/Amsterdam'};
const sub={user_id:'u1',push_enabled:true};
const task={id:'t1',owner_user_id:'u1',status:'open',soft_deleted_at:null,deadline:'2026-12-21',deadline_tijd:'15:00:00',reminder_version:2,reminder_policy:'default',prioriteit:'normaal',plan_datum:'2026-12-21',plan_tijd:'15:00:00',plan_reminder_mode:'offset_60'};
const event={id:'e1',user_id:'u1',source_type:'taak',source_id:'t1',event_type:'task_reminder',occurrence_key:'task_reminder:t1:v2',scheduled_at:'2026-12-21T10:00:00Z',metadata:{deadline:'2026-12-21',deadline_tijd:'15:00:00',deadline_at:'2026-12-21T14:00:00Z'},priority:'normaal'};
const pick=(change:any={},t:any={},p:any=pref,s:any=sub)=>decide(event,{...event,...change},{...task,...t},s,p,now);
describe('Final task notification delivery policy',()=>{
 it('permits a current due occurrence and isolates bid policy',()=>{
   expect(pick()).toEqual({action:'send',ttl:21600});
   expect(isGuardedTaskEvent({...event,event_type:'bid_expiry'})).toBe(false);
   expect(isGuardedTaskEvent({...event,source_type:'object'})).toBe(false);
 });
 it.each(['afgerond','geannuleerd'])('cancels a pending push after task becomes %s',status=>{
   expect(pick({}, {status})).toMatchObject({action:'cancel',reason:'inactive_task'});
 });
 it('never sends a stale or cross-owner event',()=>{
   expect(pick({}, {owner_user_id:'other'}).action).toBe('cancel');
   expect(pick({}, {soft_deleted_at:'2026-12-21'}).action).toBe('cancel');
   expect(pick({resolved_at:'2026-12-21'}).action).toBe('cancel');
   expect(pick({dismissed_at:'2026-12-21'}).action).toBe('cancel');
   expect(pick({occurrence_key:'task_reminder:t1:v1'}).action).toBe('cancel');
   expect(pick({}, {},pref,{...sub,user_id:'other'}).action).toBe('cancel');
   expect(pick({}, {},pref,{...sub,revoked_at:'2026-12-21'}).action).toBe('cancel');
   expect(pick({}, {},{...pref,push_enabled:false}).action).toBe('cancel');
   expect(pick({}, {},{...pref,task_due_enabled:false})).toMatchObject({action:'cancel',reason:'task_notification_disabled'});
 });
 it('rejects obsolete version, deadline/time, and removed schedule',()=>{
   expect(pick({}, {reminder_version:3})).toMatchObject({action:'cancel',reason:'obsolete_task_version'});
   expect(pick({}, {deadline:'2026-12-22'})).toMatchObject({action:'cancel',reason:'obsolete_deadline'});
   expect(pick({}, {deadline_tijd:null}).action).toBe('cancel');
   expect(pick({}, {reminder_policy:'none'}).action).toBe('cancel');
   expect(pick({metadata:{...event.metadata,deadline_at:'2026-12-21T10:59:00Z'}}).action).toBe('cancel');
   expect(pick({scheduled_at:'2026-12-21T12:00:00Z'})).toMatchObject({action:'defer',reason:'not_due'});
 });
 it('validates work-plan reminders separately from hard deadlines',()=>{
   const e={...event,event_type:'task_plan_reminder',occurrence_key:'task_plan_reminder:t1:v2',metadata:{plan_datum:task.plan_datum,plan_tijd:task.plan_tijd,reminder_mode:task.plan_reminder_mode}};
   expect(decide(e,e,task,sub,pref,now).action).toBe('send');
   expect(decide(e,e,{...task,plan_datum:null},sub,pref,now).action).toBe('cancel');
   expect(decide(e,e,{...task,plan_tijd:'16:00:00'},sub,pref,now).action).toBe('cancel');
 });
 it('checks day-only, overdue, and priority events against current timing and local date',()=>{
   const due={...event,event_type:'task_due_today',occurrence_key:'task_due_today:t1:2026-12-21:all-day',scheduled_at:null};
   expect(decide(due,due,{...task,deadline_tijd:null},sub,pref,now).action).toBe('send');
   expect(decide(due,due,task,sub,pref,now).action).toBe('cancel');
   const late={...event,event_type:'task_overdue',occurrence_key:'task_overdue:t1:2026-12-20:eod',scheduled_at:null};
   const lateTask={...task,deadline:'2026-12-20',deadline_tijd:null};
   expect(decide(late,late,lateTask,sub,pref,now).action).toBe('send');
   expect(decide(late,late,{...lateTask,deadline:'2026-12-22'},sub,pref,now).action).toBe('cancel');
   const high={...event,event_type:'high_priority_task',occurrence_key:'high_priority_task:t1',scheduled_at:null};
   expect(decide(high,high,{...task,deadline:null,prioriteit:'urgent'},sub,pref,now).action).toBe('send');
   expect(decide(high,high,{...task,prioriteit:'urgent'},sub,pref,now).action).toBe('cancel');
 });
 it('respects local day at UTC date boundary',()=>{
   const e={...event,event_type:'task_due_today',occurrence_key:'task_due_today:t1:2026-12-22:all-day',scheduled_at:null};
   const t={...task,deadline:'2026-12-22',deadline_tijd:null};
   expect(decide(e,e,t,sub,pref,Date.parse('2026-12-21T23:15:00Z')).action).toBe('send');
 });
});
describe('Queue claim simulation',()=>{
 it('two workers can only authorize one current delivery',async()=>{
   let available='initial',reads=0;
   const worker=(id:string)=>acquireCurrentDelivery(async()=>{
     if(available!=='initial')return false;
     available=id;return true;
   },async()=>{reads++;return event;},async()=>available===id);
   const out=await Promise.all([worker('lease-a'),worker('lease-b')]);
   expect(out.filter(v=>v.held)).toHaveLength(1);expect(reads).toBe(1);
 });
 it('a reschedule during read invalidates the acquired lease',async()=>{
   let available='initial';
   const out=await acquireCurrentDelivery(async()=>{available='lease-a';return true;},async()=>{available='new-date';return event;},async()=>available==='lease-a');
   expect(out).toEqual({held:false});
 });
 it('never authorizes a send on failed reads',async()=>{
   await expect(acquireCurrentDelivery(async()=>true,async()=>{throw Error('offline');},async()=>true)).rejects.toThrow('offline');
 });
 it('guards the original shared sender with CAS and fresh database rows',()=>{
   const code=fs.readFileSync('supabase/functions/notification-push-send/index.ts','utf8');
   const syntax=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
   expect(syntax.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)).toEqual([]);
   expect(code).toContain('.eq(\'id\',d.id).eq(\'available_at\',d.available_at)');
   expect(code).toContain('.eq(\'id\',d.id).eq(\'available_at\',claimUntil)');
   expect(code).toContain('taskDeliveryDecision(original,current.event,current.task,current.subscription,current.preference,Date.now())');
   expect(code).toContain('if(!checked.held)continue;');
   expect(code).toContain('event=current.event;');
   expect(code.match(/webpush\.sendNotification\(/g)).toHaveLength(1);
   expect(code.indexOf('if(!checked.held)continue;')).toBeLessThan(code.indexOf('webpush.sendNotification('));
 });
});
