import type { Taak } from '@/data/mock-data';
import { toast } from 'sonner';
import { logFollowUpCompletedVoorTaak } from '@/lib/offMarket/brieven/events';

type UpdateTaak = (id: string, patch: Partial<Taak>) => Promise<void>;
const bezig = new Set<string>();

/** Rond een taak direct af, zonder impliciet een contactmoment vast te leggen. */
export async function rondTaakDirectAf(taak: Taak, updateTaak: UpdateTaak): Promise<void> {
  if (taak.status === 'afgerond' || bezig.has(taak.id)) return;
  bezig.add(taak.id);
  try {
    await updateTaak(taak.id, { status: 'afgerond' });
    toast.success('Taak afgerond');
    // Bestaande, fail-soft acquisitiemeting; geen contactmoment of vervolgtaak.
    await logFollowUpCompletedVoorTaak(taak.id);
  } catch (error) {
    toast.error(`Afronden mislukt: ${error instanceof Error ? error.message : 'onbekende fout'}`);
  } finally {
    bezig.delete(taak.id);
  }
}
