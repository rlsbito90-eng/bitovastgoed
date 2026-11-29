import type { TaakPrioriteit } from '@/data/mock-data';
import { mandateRenewalIdentity } from '@/lib/tasks/sourceIdentity';
import type { MandateStatus } from './connectPublicatieClient';
import { bepaalMandaatbewaking, mandaatOpvolgdatums } from './mandateMonitoring';

/** Desired state for a single owner-bound CRM task; no database writes.
 * The server must re-evaluate authority, owner and mandate status atomically.
 * A completed task is history, not evidence of a renewal.
 */
export function planMandaatOpvolgtaak(mandate: MandateStatus | undefined, now: Date) {
  const monitoring = bepaalMandaatbewaking(mandate, now);
  if (!mandate || mandate.status === 'ontbreekt') return null;
  const identity = mandateRenewalIdentity(mandate.id);
  if (monitoring.fase === 'onbekend') return null;
  if (monitoring.fase === 'beeindigd' || monitoring.fase === 'verlopen') {
    return { actie: 'sluiten' as const, identity };
  }
  if (mandate.status !== 'actief' || !('deadline' in monitoring) || !monitoring.opvolgen) return null;
  const dates = mandaatOpvolgdatums(mandate);
  if (!dates) return null;
  const prioriteit: TaakPrioriteit = monitoring.fase === 'urgent' ? 'urgent' : monitoring.fase === 'hoog' ? 'hoog' : 'normaal';
  return {
    actie: 'opvolgen' as const,
    identity,
    titel: 'Bito Connect: mandaatverlenging opvolgen',
    typeTaak: 'Follow-up' as const,
    deadline: dates.eersteOpvolging,
    prioriteit,
    mandaatEinde: monitoring.deadline,
  };
}
