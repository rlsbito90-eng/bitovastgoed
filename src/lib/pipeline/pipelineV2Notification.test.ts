import {describe,it,expect} from 'vitest';
import {taskCurrentDeliveryDecision} from '../../../supabase/functions/notification-push-send/task-current-policy';
const e={id:'event',source_type:'taak',source_id:'task',user_id:'owner',occurrence_key:'v1',scheduled_at:'2026-01-01T10:00:00Z'};
const t={id:'task',owner_user_id:'owner',status:'open',soft_deleted_at:null};
const now=Date.parse('2026-01-01T10:00:00Z');
describe('central task push preflight',()=>{
 it('permits an active due event',()=>expect(taskCurrentDeliveryDecision(e,e,t,now)).toBe('send'));
 it('rejects resolved or cancelled tasks and wrong owner',()=>{
  expect(taskCurrentDeliveryDecision(e,{...e,resolved_at:e.scheduled_at},t,now)).toBe('cancel');
  expect(taskCurrentDeliveryDecision(e,e,{...t,status:'geannuleerd'},now)).toBe('cancel');
  expect(taskCurrentDeliveryDecision(e,e,{...t,owner_user_id:'other'},now)).toBe('cancel');
 });
 it('defers a stale schedule or future event',()=>{
  expect(taskCurrentDeliveryDecision(e,{...e,scheduled_at:'2026-01-02T10:00:00Z'},t,now)).toBe('defer');
  expect(taskCurrentDeliveryDecision(e,e,t,now-1)).toBe('defer');
 });
});
