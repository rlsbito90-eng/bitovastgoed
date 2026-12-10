import { describe, expect, it } from 'vitest';
import { bidDeadlineDeliveryDecision as decide } from '../../supabase/functions/notification-push-send/bid-deadline-policy';

const now=Date.parse('2026-12-15T14:00:00Z');
const event={event_type:'bid_expiry',source_type:'taak',scheduled_at:'2026-12-15T14:00:00Z',metadata:{deadline_at:'2026-12-15T16:00:00Z'},priority:'hoog'};
describe('laatste biedingsdeadlinecontrole voor push',()=>{
  it('beperkt de bewaartijd tot de deadline',()=>expect(decide(event,null,now)).toEqual({action:'send',ttl:7200}));
  it('stuurt niet vóór het geplande tijdstip',()=>expect(decide(event,null,now-1).action).toBe('defer'));
  it('stuurt geen verstreken deadline, ook niet bij minder dan een seconde',()=>{
    expect(decide(event,null,now+7200000).action).toBe('cancel');
    expect(decide(event,null,now+7199500).action).toBe('cancel');
  });
  it('annuleert opgeloste en genegeerde meldingen',()=>{
    expect(decide({...event,resolved_at:'now'},null,now).action).toBe('cancel');
    expect(decide({...event,dismissed_at:'now'},null,now).action).toBe('cancel');
  });
  it('respecteert de actuele voorkeuren en weigert onvolledige events',()=>{
    expect(decide(event,{bid_expiry_enabled:false},now).action).toBe('cancel');
    expect(decide(event,{push_enabled:false},now).action).toBe('cancel');
    expect(decide({...event,metadata:{}},null,now).action).toBe('cancel');
  });
});
