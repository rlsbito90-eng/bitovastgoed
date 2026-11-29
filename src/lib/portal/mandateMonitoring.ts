import type { MandateStatus } from './connectPublicatieClient';

/**
 * Internal display/CRM planning policy only. The database release gate remains
 * authoritative. A pending extension never overrides the approved end date.
 */
const amsterdamDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit',
});
function localDay(time: number): number {
  const parts = amsterdamDate.formatToParts(new Date(time));
  const part = (key: string) => Number(parts.find(p => p.type === key)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day')) / 86400000;
}

export type MandateMonitoring =
  | { fase: 'geen' | 'beeindigd' | 'onbekend'; opvolgen: false }
  | { fase: 'voorbereiding' | 'actief' | 'herinnering' | 'hoog' | 'urgent' | 'verlopen';
      opvolgen: boolean; deadline: string; resterendeDagen: number; mandaatId: string };

export function bepaalMandaatbewaking(m: MandateStatus | undefined, now: Date): MandateMonitoring {
  const t = now.getTime();
  if (!Number.isFinite(t) || !m) return { fase: 'onbekend', opvolgen: false };
  if (m.status === 'ontbreekt') return { fase: 'geen', opvolgen: false };
  if (m.status === 'opgezegd' || m.status === 'toestemming_vervallen') {
    return { fase: 'beeindigd', opvolgen: false };
  }
  if (m.status === 'actief' && !m.einde) return { fase: 'onbekend', opvolgen: false };
  const deadline = m.einde ?? m.uiterlijkPubliceren;
  const end = Date.parse(deadline);
  if (!Number.isFinite(end)) return { fase: 'onbekend', opvolgen: false };
  const resterendeDagen = Math.max(0, localDay(end) - localDay(t));
  const common = { deadline, resterendeDagen, mandaatId: m.id };
  if (m.status === 'verlopen' || end <= t) {
    return { ...common, fase: 'verlopen', opvolgen: false };
  }
  // The pre-publication deadline is distinct from the exclusivity end.
  if (m.status === 'akkoord') return { ...common, fase: 'voorbereiding', opvolgen: false };
  if (m.status !== 'actief' || !m.einde) return { fase: 'onbekend', opvolgen: false };
  const fase = resterendeDagen <= 3 ? 'urgent'
    : resterendeDagen <= 7 ? 'hoog'
    : resterendeDagen <= 14 ? 'herinnering' : 'actief';
  return { ...common, fase, opvolgen: fase !== 'actief' };
}
