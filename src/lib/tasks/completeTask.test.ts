import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Taak } from '@/data/mock-data';
import { rondTaakDirectAf } from './completeTask';
import { toast } from 'sonner';
import { logFollowUpCompletedVoorTaak } from '@/lib/offMarket/brieven/events';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/offMarket/brieven/events', () => ({ logFollowUpCompletedVoorTaak: vi.fn(async () => {}) }));

const taak = { id: 'taak-1', status: 'open' } as Taak;
beforeEach(() => vi.clearAllMocks());

describe('directe taakafronding', () => {
  it('werkt alleen de taakstatus bij en behoudt acquisitiemeting', async () => {
    const update = vi.fn(async () => {});
    await rondTaakDirectAf(taak, update);
    expect(update).toHaveBeenCalledExactlyOnceWith(taak.id, { status: 'afgerond' });
    expect(logFollowUpCompletedVoorTaak).toHaveBeenCalledExactlyOnceWith(taak.id);
    expect(toast.success).toHaveBeenCalledWith('Taak afgerond');
  });
  it('meldt geen succes bij een mislukte opslag en laat opnieuw proberen', async () => {
    const update = vi.fn(async () => {}).mockRejectedValueOnce(new Error('offline'));
    await rondTaakDirectAf(taak, update);
    expect(toast.success).not.toHaveBeenCalled();
    expect(logFollowUpCompletedVoorTaak).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Afronden mislukt: offline');
    await rondTaakDirectAf(taak, update);
    expect(toast.success).toHaveBeenCalledOnce();
  });
  it('negeert dubbele klikken tijdens opslag en reeds afgeronde taken', async () => {
    let finish!: () => void;
    const update = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const first = rondTaakDirectAf(taak, update);
    await rondTaakDirectAf(taak, update);
    finish();
    await first;
    await rondTaakDirectAf({ ...taak, status: 'afgerond' }, update);
    expect(update).toHaveBeenCalledOnce();
  });
});
