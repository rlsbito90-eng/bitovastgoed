import {addPreparationDays,amsterdamCalendarDate} from './mandatePreparation';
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
  | { fase: 'voorbereiding' | 'voorbereiding_achterstallig'; opvolgen: false; streefdatum: string; hardeDeadline: string | null; mandaatId: string; resterendeDagen: number }
  | { fase: 'actief' | 'herinnering' | 'hoog' | 'urgent' | 'verlopen';
      opvolgen: boolean; deadline: string; resterendeDagen: number; mandaatId: string };

export function bepaalMandaatbewaking(m: MandateStatus | undefined, now: Date): MandateMonitoring {
  const t = now.getTime();
  if (!Number.isFinite(t) || !m) return { fase: 'onbekend', opvolgen: false };
  if (m.status === 'ontbreekt') return { fase: 'geen', opvolgen: false };
  if (m.status === 'opgezegd' || m.status === 'toestemming_vervallen') {
    return { fase: 'beeindigd', opvolgen: false };
  }
  if (m.status === 'actief' && !m.einde) return { fase: 'onbekend', opvolgen: false };
  if(m.status==='akkoord'){
    const hard=m.uiterlijkPubliceren;
    if(hard&&(!Number.isFinite(Date.parse(hard))))return {fase:'onbekend',opvolgen:false};
    if(hard&&Date.parse(hard)<=t)return {fase:'verlopen',opvolgen:false,deadline:hard,resterendeDagen:0,mandaatId:m.id};
    const streefdatum=addPreparationDays(amsterdamCalendarDate(new Date(m.akkoordOp)));
    if(!streefdatum)return {fase:'onbekend',opvolgen:false};
    const today=amsterdamCalendarDate(now);
    const difference=(Date.parse(streefdatum)-Date.parse(today))/86400000;
    return {fase:difference<0?'voorbereiding_achterstallig':'voorbereiding',opvolgen:false,streefdatum,hardeDeadline:hard,mandaatId:m.id,resterendeDagen:Math.max(0,difference)};
  }
  const deadline = m.einde ?? m.uiterlijkPubliceren;
  if (!deadline) return {fase:'onbekend',opvolgen:false};
  const end = Date.parse(deadline);
  if (!Number.isFinite(end)) return { fase: 'onbekend', opvolgen: false };
  const resterendeDagen = Math.max(0, localDay(end) - localDay(t));
  const common = { deadline, resterendeDagen, mandaatId: m.id };
  if (m.status === 'verlopen' || end <= t) {
    return { ...common, fase: 'verlopen', opvolgen: false };
  }
  if (m.status !== 'actief' || !m.einde) return { fase: 'onbekend', opvolgen: false };
  const fase = resterendeDagen <= 3 ? 'urgent'
    : resterendeDagen <= 7 ? 'hoog'
    : resterendeDagen <= 14 ? 'herinnering' : 'actief';
  return { ...common, fase, opvolgen: fase !== 'actief' };
}

export type MandateFollowupDates = {
  eersteOpvolging: string;
  hogePrioriteit: string;
  urgenteOpvolging: string;
  einddatum: string;
};

/** ISO calendar dates in Amsterdam, suitable for the CRM deadline date field.
 * The actual release gate still uses the original exact end timestamp.
 */
export function mandaatOpvolgdatums(m: MandateStatus | undefined): MandateFollowupDates | null {
  if (!m || m.status === 'ontbreekt' || !m.einde) return null;
  const end = Date.parse(m.einde);
  if (!Number.isFinite(end)) return null;
  const day = localDay(end);
  const date = (offset: number) => new Date((day - offset) * 86400000).toISOString().slice(0, 10);
  return { eersteOpvolging: date(14), hogePrioriteit: date(7), urgenteOpvolging: date(3), einddatum: date(0) };
}
