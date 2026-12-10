// Pure policy for the final pre-send check of centrally linked bid deadlines.
export function bidDeadlineDeliveryDecision(event: any, preference: any, nowMs: number):
  { action: 'send'; ttl: number } | { action: 'cancel' | 'defer'; reason: string } {
  if (!event || event.event_type !== 'bid_expiry' || event.source_type !== 'taak' ||
      event.resolved_at || event.dismissed_at) return { action: 'cancel', reason: 'inactive_source_or_subscription' };
  if (preference?.push_enabled === false || preference?.bid_expiry_enabled === false)
    return { action: 'cancel', reason: 'bid_expiry_disabled' };
  const end = Date.parse(event.metadata?.deadline_at ?? '');
  const scheduled = Date.parse(event.scheduled_at ?? '');
  if (!Number.isFinite(end) || !Number.isFinite(scheduled) || scheduled >= end || !Number.isFinite(nowMs))
    return { action: 'cancel', reason: 'invalid_bid_deadline' };
  const seconds = Math.floor((end - nowMs) / 1000);
  if (seconds < 1) return { action: 'cancel', reason: 'bid_deadline_elapsed' };
  if (scheduled > nowMs) return { action: 'defer', reason: 'not_due' };
  return { action: 'send', ttl: Math.min(event.priority === 'kritiek' ? 86400 : 21600, seconds) };
}
