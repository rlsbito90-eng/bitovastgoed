import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Taak } from '@/data/mock-data';
import type { TaskPlanningMeta } from '@/lib/tasks/planning';
import { groupTodayWork, isTaskRolledOver } from '@/lib/tasks/workView';

const page = readFileSync(resolve(process.cwd(), 'src/pages/DashboardPage.tsx'), 'utf8');
const selection = readFileSync(resolve(process.cwd(), 'src/lib/dashboard/cockpitSelection.ts'), 'utf8');

const now = new Date('2026-11-03T10:00:00');
const taak = (id: string, over: Partial<Taak> = {}): Taak =>
  ({ id, titel: id, status: 'open', prioriteit: 'normaal', deadline: null, deadlineTijd: null, ...over }) as unknown as Taak;
const plannen: Record<string, Partial<TaskPlanningMeta>> = {};
const planningFor = (t: Taak): TaskPlanningMeta =>
  ({ id: t.id, planDatum: null, planTijd: null, planningBucket: 'open', ...(plannen[t.id] ?? {}) }) as TaskPlanningMeta;

describe('Dashboard D2 — werklijst met dezelfde regels als Taken', () => {
  const taken = [
    taak('te-laat-oud', { deadline: '2026-10-20' } as Partial<Taak>),
    taak('te-laat-nieuw', { deadline: '2026-11-02' } as Partial<Taak>),
    taak('door-1nov'),
    taak('door-30okt'),
    taak('vandaag-plan'),
    taak('vandaag-deadline', { deadline: '2026-11-03', deadlineTijd: '17:00' } as Partial<Taak>),
    taak('komend'),
    taak('wacht', { status: 'wacht_op_reactie' } as Partial<Taak>),
    taak('klaar', { status: 'afgerond' } as Partial<Taak>),
    taak('later-geparkeerd'),
    taak('door-maar-te-laat', { deadline: '2026-11-01' } as Partial<Taak>),
  ];
  Object.assign(plannen, {
    'door-1nov': { planDatum: '2026-11-01' },
    'door-30okt': { planDatum: '2026-10-30' },
    'vandaag-plan': { planDatum: '2026-11-03', planTijd: '14:00' },
    'komend': { planDatum: '2026-11-10' },
    'wacht': { planDatum: '2026-11-01' },
    'later-geparkeerd': { planDatum: '2026-11-01', planningBucket: 'later' },
    'door-maar-te-laat': { planDatum: '2026-10-28' },
  });
  const groups = groupTodayWork(taken, planningFor, now);
  const ids = (list: Taak[]) => list.map(t => t.id);

  it('deelt in drie groepen en sorteert ze', () => {
    expect(ids(groups.achterstallig)).toEqual(['te-laat-oud', 'door-maar-te-laat', 'te-laat-nieuw']);
    expect(ids(groups.doorgeschoven)).toEqual(['door-30okt', 'door-1nov']);
    expect(ids(groups.vandaag)).toEqual(['vandaag-plan', 'vandaag-deadline']);
  });

  it('elke taak staat in hoogstens één groep; wachtend, afgerond, komend en Later vallen erbuiten', () => {
    const alle = [...groups.achterstallig, ...groups.doorgeschoven, ...groups.vandaag].map(t => t.id);
    expect(new Set(alle).size).toBe(alle.length);
    for (const uit of ['komend', 'wacht', 'klaar', 'later-geparkeerd']) expect(alle).not.toContain(uit);
  });

  it('doorgeschoven = exact isTaskRolledOver, dus gelijk aan de Taken-module', () => {
    const verwacht = taken.filter(t => t.status !== 'wacht_op_reactie' && isTaskRolledOver(t, planningFor(t), now)).map(t => t.id).sort();
    expect(ids(groups.doorgeschoven).sort()).toEqual(verwacht);
  });

  it('dashboard gebruikt de werklijst en TaskRow, zonder de oude Vandaag-strip, hero en KPI-kaarten', () => {
    expect(page).toContain('listTaskPlanning');
    expect(page).toContain('selectCockpitWork(');
    expect(selection).toContain('groupTodayWork(source.taken,t=>planningForTask(t,source.planning),now,');
    expect(page).toContain('<DashboardWerklijst');
    expect(page).toContain('<TaskRow');
    expect(page).toContain('<TaakAfrondenDialog');
    expect(page).not.toContain('<VandaagStrip');
    expect(page).not.toContain('<KPICard');
    expect(page).toContain("objects:store.loading||objectStatus!=='klaar'?null:actieveObjecten");
    const metrics = readFileSync(resolve(process.cwd(), 'src/lib/dashboard/cockpitMetrics.ts'), 'utf8');
    expect(metrics).toContain('berekenAanbodvolume(input.objects)');
    expect(page).toContain('aanbodvolume={cockpit.activeOfferCents===null?null:');
    expect(page).toContain('totaal:cockpit.activeOfferCents/100');
    expect(page).not.toContain('kpi-hero');
    expect(page.indexOf('<DashboardKengetallen')).toBeLessThan(page.indexOf('<DashboardWerklijst'));
  });

  it('commerciële prioriteit beslist alleen bij gelijkwaardige planning en nooit vóór een harde deadline', () => {
    const voorbeelden = [
      taak('oud-laag', {deadline:'2026-11-01'} as Partial<Taak>),
      taak('nieuw-hoog', {deadline:'2026-11-02'} as Partial<Taak>),
      taak('vroeg-laag', {deadline:'2026-11-03',deadlineTijd:'12:00'} as Partial<Taak>),
      taak('laat-hoog', {deadline:'2026-11-03',deadlineTijd:'16:00'} as Partial<Taak>),
      taak('gelijk-laag', {deadline:'2026-11-03',deadlineTijd:'16:00'} as Partial<Taak>),
      taak('door-oud-laag'),
      taak('door-nieuw-laag'),
      taak('door-nieuw-hoog'),
    ];
    const plannenVoor = (t:Taak):TaskPlanningMeta => ({
      ...planningFor(t),
      planDatum:t.id.startsWith('door-oud')?'2026-10-30':t.id.startsWith('door-nieuw')?'2026-11-01':null,
    });
    const rank=(t:Taak)=>t.id.endsWith('-hoog')?0:2;
    const result=groupTodayWork(voorbeelden,plannenVoor,now,(a,b)=>rank(a)-rank(b));
    expect(ids(result.achterstallig)).toEqual(['oud-laag','nieuw-hoog']);
    expect(ids(result.doorgeschoven)).toEqual(['door-oud-laag','door-nieuw-hoog','door-nieuw-laag']);
    expect(ids(result.vandaag)).toEqual(['vroeg-laag','laat-hoog','gelijk-laag']);
    // Omgekeerde invoer bewijst dat de prioriteit en niet de oorspronkelijke volgorde beslist.
    const reversed=groupTodayWork([...voorbeelden].reverse(),plannenVoor,now,(a,b)=>rank(a)-rank(b));
    expect(ids(reversed.vandaag)).toEqual(ids(result.vandaag));
    expect(ids(reversed.doorgeschoven)).toEqual(ids(result.doorgeschoven));
  });

  it('achterstallig-kengetal komt uit dezelfde werklijst', () => {
    expect(page).toContain("overdueTasks:store.loading||workStatus!=='klaar'?null:werklijst.achterstallig.length");
    expect(page).toContain('achterstallig={cockpit.overdueTasks}');
  });

  it('de vier kengetallen komen niet nog eens elders op het dashboard terug', () => {
    expect(page).not.toContain('label="Actieve objecten"');
    expect(page).not.toContain('Actief aanbodvolume');
  });
});

describe('Dashboard D3 — Aandacht nodig', () => {
  it('staat naast Mijn werkzaamheden en gebruikt de gedeelde logica', () => {
    expect(page).toContain('<DashboardAandacht');
    expect(page).toContain('selectCockpitAttention(');
    expect(selection).toContain('bepaalAandacht(');
    expect(page).toContain('useBiedingen({ all: true })');
    expect(page).toContain('lg:grid-cols-2');
    expect(page.indexOf('<DashboardWerklijst')).toBeLessThan(page.indexOf('<DashboardAandacht'));
  });

  it('leest live uit de store, zodat nieuwe taken en contactmomenten direct doorwerken', () => {
    expect(page).toContain('store.contactMoments');
    expect(page).toContain('store.pipelineKandidaten');
    expect(selection).toContain('source.planning.get(t.id)?.planDatum');
  });

  it('plannen legt een plandatum vast (geen harde deadline) en werkt de planning direct bij', () => {
    expect(page).toContain('<OpvolgingPlannenDialog');
    expect(page).not.toContain('defaultDeadline={vandaagKey}');
    const dialog = readFileSync(resolve(process.cwd(), 'src/components/dashboard/OpvolgingPlannenDialog.tsx'), 'utf8');
    expect(dialog).toContain('deadline: metDeadline && deadline ? deadline : undefined');
    expect(dialog).toContain("{ planDatum, planTijd: null, planningBucket: 'open' }");
    expect(page).toContain('getTaskPlanning(id).then(planning => setPlanningRows');
    expect(page).toContain('...rows.filter(row => row.id !== id), planning');
  });

  it('geeft de partij van een bieding door via de bestaande relatienaam', () => {
    expect(page).toContain('relatieNaam:id=>');
    expect(page).toContain('getRelatieNaamCompact(rel, store.contactpersonen)');
  });

});

describe('Dashboard D4 — verhuisd naar Rapportage', () => {
  const rapportage = readFileSync(resolve(process.cwd(), 'src/pages/RapportagePage.tsx'), 'utf8');
  const dealflow = readFileSync(resolve(process.cwd(), 'src/components/rapportage/ActueleDealflow.tsx'), 'utf8');
  const verhuisd = ['Object Pipeline momentum', 'Concrete transacties', 'Dealflow health', '<CommissieWidget', 'Fee forecast', 'Acquisitie</h2>'];

  it('het dashboard bevat alleen nog kengetallen, Mijn werkzaamheden en Aandacht nodig', () => {
    for (const s of [...verhuisd, 'Nieuwe kansen', 'ForecastWidget', 'AcquisitieDashboardSectie', 'MiniStat']) expect(page).not.toContain(s);
    const volgorde = ['<DashboardKengetallen', '<DashboardWerklijst', '<DashboardAandacht'].map(s => page.indexOf(s));
    expect(volgorde.every(i => i > 0)).toBe(true);
    expect([...volgorde].sort((a, b) => a - b)).toEqual(volgorde);
  });

  it('de zes onderdelen staan in Rapportage', () => {
    expect(rapportage).toContain('<ActueleDealflow />');
    for (const s of verhuisd) expect(dealflow).toContain(s);
  });

  it('concrete transacties blijven volledig: zelfde selectie, sortering en velden', () => {
    expect(dealflow).toContain('isConcreteTransactionPosition(stageForObject(deal.objectId), preferredBidderStage)');
    expect(dealflow).toContain('.slice(0, 6)');
    expect(dealflow).toContain('vanaf Preferred bidder / exclusiviteit');
    for (const s of ['to={`/deals/${deal.id}`}', 'object?.vraagprijs', 'deal.commissieBedrag', '<TrajectoryStageBadge objectId={deal.objectId} />', 'object.plaats', 'Alle deals']) expect(dealflow).toContain(s);
  });

  it('Rapportage heeft één Object Pipeline momentum; de KPI Object Pipeline blijft', () => {
    expect(rapportage.split('Object Pipeline momentum').length - 1).toBe(1); // alleen in de kopcommentaar
    expect(rapportage).not.toContain('<h2 className="section-title">Object Pipeline momentum</h2>');
    expect(rapportage).toContain('const funnel = useMemo');
    expect(rapportage).toContain('label="Object Pipeline"');
    expect(dealflow.split('Object Pipeline momentum</h2>').length - 1).toBe(1);
  });

  it('Commissie-widget toont binnen Rapportage geen link naar zichzelf', () => {
    expect(dealflow).toContain('<CommissieWidget toonRapportageLink={false} />');
  });

  it('Nieuwe kansen is tijdelijk verwijderd, ook uit Rapportage', () => {
    expect(dealflow).not.toContain('Nieuwe kansen');
    expect(rapportage).not.toContain('Nieuwe kansen');
  });
});

describe('Dashboard D5 — Lopende transacties', () => {
  it('staat onder Aandacht nodig en rekent op de kandidatenpipeline', () => {
    expect(page).toContain('<DashboardLopendeTransacties overzicht={lopendeTransacties} status={transactionsStatus} />');
    expect(page.indexOf('<DashboardAandacht')).toBeLessThan(page.indexOf('<DashboardLopendeTransacties'));
    expect(page).toContain('selectCockpitTransactions(');
    expect(selection).toContain('bepaalLopendeTransacties({');
    expect(page).toContain('kandidaten:store.pipelineKandidaten');
  });
});
