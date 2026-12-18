import { describe, it, expect } from 'vitest';
import { canonicalViewingUid, legacyCoveredByBinding, type LegacyOccurrence, type LegacyViewingBinding } from '../../../supabase/functions/bito-ical-feed/viewing-identity';
import type { AgendaPipeline, AgendaVisit } from '../../../supabase/functions/bito-ical-feed/viewing-dedup';

const pipeline: AgendaPipeline[] = [
  { id: 'p1', object_id: 'o', relatie_id: 'r' },
  { id: 'p2', object_id: 'o', relatie_id: 'r' },
  { id: 'p3', object_id: 'o', relatie_id: 'other' },
];
const first: AgendaVisit = {id:'v1',object_pipeline_id:'p1',gepland_op:'2026-07-04T08:30:00Z',status:'gepland'};
const legacy: LegacyOccurrence = {source:'pipeline',sourceId:'p1',occurrenceId:'old-1',objectId:'o',relatieId:'r'};
const binding: LegacyViewingBinding = {...legacy,viewingId:'v1'};
const covered = (event = legacy, links: LegacyViewingBinding[] = [binding], visits: AgendaVisit[] = [first]) =>
  legacyCoveredByBinding(event, links, visits, pipeline);

describe('Expliciete overdracht agenda-afspraak', () => {
  it('onderdrukt alleen een afspraak met expliciete bevestigde koppeling', () => {
    expect(covered()).toBe(true);
    expect(covered(legacy, [])).toBe(false);
  });
  it('laat een herplande afspraak niet dubbel terugkomen', () => {
    const moved = {...first,gepland_op:'2026-12-10T09:30:00Z'};
    expect(covered(legacy,[binding],[moved])).toBe(true);
    expect(canonicalViewingUid(moved.id)).toBe(canonicalViewingUid(first.id));
  });
  it('laat annulering en no-show niet terugkomen als oude afspraak', () => {
    for (const status of ['geannuleerd','niet_verschenen','afgerond','in_uitvoering']) {
      expect(covered(legacy,[binding],[{...first,status}])).toBe(true);
    }
  });
  it('behoudt een nieuwe afspraak op dezelfde legacy-rij, zelfs als de datum opnieuw gelijk zou zijn', () => {
    expect(covered({...legacy,occurrenceId:'new-2'})).toBe(false);
  });
  it('behoudt een andere pipeline-afspraak van dezelfde object-kopercombinatie', () => {
    expect(covered({...legacy,sourceId:'p2'})).toBe(false);
    expect(covered(legacy,[binding],[{...first,object_pipeline_id:'p2'}])).toBe(false);
  });
  it('herkent een expliciete dealbinding, niet een andere deal of pipelinebinding', () => {
    const deal: LegacyOccurrence = {...legacy,source:'deal',sourceId:'d1'};
    expect(covered(deal,[{...deal,viewingId:'v1'}])).toBe(true);
    expect(covered({...deal,sourceId:'d2'},[{...deal,viewingId:'v1'}])).toBe(false);
    expect(covered(deal)).toBe(false);
  });
  it('behoudt een afspraak als de object-koperkoppeling niet meer klopt', () => {
    expect(covered(legacy,[binding],[{...first,object_pipeline_id:'p3'}])).toBe(false);
  });
  it('behoudt de afspraak bij ontbrekende, ongeldige of onvolledige gegevens', () => {
    expect(covered(legacy,[binding],[])).toBe(false);
    expect(covered(legacy,[binding],[{...first,status:'onbekend'}])).toBe(false);
    expect(covered(legacy,[binding],[{...first,gepland_op:'invalid'}])).toBe(false);
    expect(covered({...legacy,occurrenceId:''})).toBe(false);
    expect(covered({...legacy,source:'invalid'} as unknown as LegacyOccurrence)).toBe(false);
  });
  it('behoudt de afspraak bij conflicterende of dubbele koppelingen', () => {
    expect(covered(legacy,[binding,{...binding,viewingId:'v2'}],[first,{...first,id:'v2'}])).toBe(false);
    expect(covered(legacy,[binding,binding])).toBe(false);
    expect(covered(legacy,[binding,{...binding,relatieId:'other'}])).toBe(false);
    expect(covered(legacy,[binding],[first,first])).toBe(false);
  });
  it('gebruikt afzonderlijke stabiele UID’s voor meerdere bezichtigingen', () => {
    expect(canonicalViewingUid('v1')).toBe('crm-bezichtiging-v1-v1@bitovastgoed.nl');
    expect(canonicalViewingUid('v2')).toBe('crm-bezichtiging-v1-v2@bitovastgoed.nl');
  });
});
