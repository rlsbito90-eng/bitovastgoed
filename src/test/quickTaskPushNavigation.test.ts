// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const origin = 'https://crm.example.com';
const id = 'a1111111-2222-3333-4444-555555555555';
const source = readFileSync('public/sw.js', 'utf8');

async function click(href: string, eventId: string | null, warm: boolean) {
  const handlers: Record<string, (event: any) => void> = {};
  const openWindow = vi.fn(async () => {});
  const postMessage = vi.fn();
  const focus = vi.fn(async () => {});
  const close = vi.fn();
  runInNewContext(source, {
    URL,
    self: {
      location: { origin },
      addEventListener: (type: string, handler: (event: any) => void) => { handlers[type] = handler; },
      clients: {
        matchAll: async () => warm ? [{ url: origin + '/', focus, postMessage }] : [],
        openWindow,
      },
    },
  });
  let pending: Promise<unknown> | undefined;
  handlers.notificationclick({
    notification: { close, data: { href, notificationEventId: eventId } },
    waitUntil: (promise: Promise<unknown>) => { pending = promise; },
  });
  await pending;
  expect(close).toHaveBeenCalledOnce();
  return { openWindow, postMessage, focus };
}

describe('Snelle taakafhandeling vanuit push', () => {
  it('opent de compacte route bij koude start', async () => {
    const { openWindow } = await click('/taken/' + id, 'event', false);
    expect(openWindow).toHaveBeenCalledWith('/taken/' + id + '?snel=1');
  });
  it('navigeert in een bestaande CRM-sessie', async () => {
    const { postMessage, focus } = await click('/taken/' + id, 'event', true);
    expect(focus).toHaveBeenCalledOnce();
    expect(postMessage).toHaveBeenCalledWith({type: 'BITO_NOTIFICATION_NAVIGATE', href: '/taken/' + id + '?snel=1'});
  });
  it('behoudt overige interne deep-links', async () => {
    const { openWindow } = await click('/off-market?tab=acquisitie', 'event', false);
    expect(openWindow).toHaveBeenCalledWith('/off-market?tab=acquisitie');
  });
  it('behoudt taakroute zonder notificatie-ID', async () => {
    const { openWindow } = await click('/taken/' + id, null, false);
    expect(openWindow).toHaveBeenCalledWith('/taken/' + id);
  });
  it('weigert externe bestemmingen', async () => {
    const { openWindow } = await click('https://other.example/taken/' + id + '?snel=1', 'event', false);
    expect(openWindow).toHaveBeenCalledWith('/');
  });
});
