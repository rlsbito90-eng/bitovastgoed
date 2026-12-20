import { useEffect, useMemo, useState } from 'react';
import { saveListContext } from '@/lib/listNavigation';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { useAcquisitie } from '@/hooks/useAcquisitie';
import { useDataStore } from '@/hooks/useDataStore';
import {
  ACQUISITIE_STATUS_LABEL, ACQUISITIE_STATUS_VOLGORDE,
  CAMPAGNE_KANAAL_LABEL, CAMPAGNE_STATUS_LABEL,
  targetIsActief, targetTitel,
  type AcquisitieStatus, type AcquisitieTarget,
} from '@/lib/acquisitie';
import AcquisitieStatusBadge from '@/components/acquisitie/AcquisitieStatusBadge';
import GeenActieBadge, { isVerlopen as datumVerlopen } from '@/components/GeenActieBadge';
import AcquisitieTargetFormDialog from '@/components/forms/AcquisitieTargetFormDialog';
import AcquisitieCampagneFormDialog from '@/components/forms/AcquisitieCampagneFormDialog';
import { getRelatieNaamCompact } from '@/lib/relatieNaam';
import CrmFilterToolbar, { filterOptions } from '@/components/CrmFilterToolbar';
import { usePipelineViewFilter as useCrmListViewFilter } from '@/hooks/usePipelineViewFilter';
import { useSortPreference } from '@/hooks/useSortPreference';
import { byDate, byString, combine } from '@/lib/sorting/comparators';
import { smartAcquisitieCompare } from '@/lib/sorting/urgency';
import type { SortOption } from '@/lib/sorting/types';

type Tab = 'targets' | 'campagnes';

export default function AcquisitiePage() {
  const { targets, campagnes, laden } = useAcquisitie();
  const { getRelatieById, contactpersonen } = useDataStore();
  const [tab, setTab] = useCrmListViewFilter<Tab>('acquisition-list','tab','targets');
  const [zoek, setZoek] = useCrmListViewFilter('acquisition-list','zoek','');
  const [statusFilter, setStatusFilter] = useCrmListViewFilter<AcquisitieStatus | ''>('acquisition-list','statusFilter','');
  const [plaatsFilter, setPlaatsFilter] = useCrmListViewFilter('acquisition-list','plaatsFilter','');
  const [campagneFilter, setCampagneFilter] = useCrmListViewFilter('acquisition-list','campagneFilter','');
  const [prioriteitFilter, setPrioriteitFilter] = useCrmListViewFilter<string>('acquisition-list','prioriteitFilter','');
  const [typeFilter, setTypeFilter] = useCrmListViewFilter('acquisition-list','typeFilter','');
  const [targetForm, setTargetForm] = useState<{ open: boolean; target: AcquisitieTarget | null }>({ open: false, target: null });
  const [campagneForm, setCampagneForm] = useState<{ open: boolean; campagne: any }>({ open: false, campagne: null });

  const sortOptions = useMemo<SortOption<AcquisitieTarget>[]>(() => [
    { value: 'slim', label: 'Slimme volgorde', compare: smartAcquisitieCompare() },
    { value: 'volgende_actie', label: 'Volgende actie eerst', compare: byDate<AcquisitieTarget>(t => t.volgendeActieDatum, 'asc') },
    { value: 'laatste_actie', label: 'Laatste actie eerst', compare: byDate<AcquisitieTarget>(t => t.laatsteActieDatum, 'desc') },
    { value: 'status', label: 'Status', compare: combine(byString<AcquisitieTarget>(t => t.status), byString<AcquisitieTarget>(t => targetTitel(t))) },
    { value: 'plaats', label: 'Plaats A-Z', compare: byString<AcquisitieTarget>(t => t.plaats ?? '') },
    { value: 'gewijzigd', label: 'Laatst gewijzigd', compare: byDate<AcquisitieTarget>(t => t.updatedAt, 'desc') },
    { value: 'nieuwste', label: 'Nieuwste eerst', compare: byDate<AcquisitieTarget>(t => t.createdAt, 'desc') },
  ], []);
  const [sortValue, setSortValue] = useSortPreference('acquisitie-targets', 'slim', sortOptions.map(o => o.value));
  const activeSort = sortOptions.find(o => o.value === sortValue) ?? sortOptions[0];

  const gefilterdeTargets = useMemo(() => {
    const list = targets.filter(t => {
      if (statusFilter && t.status !== statusFilter) return false;
      if (plaatsFilter && !(t.plaats ?? '').toLowerCase().includes(plaatsFilter.toLowerCase())) return false;
      if (campagneFilter && t.campagneId !== campagneFilter) return false;
      if (prioriteitFilter && String(t.prioriteit) !== prioriteitFilter) return false;
      if (typeFilter && !(t.typeVastgoed ?? '').toLowerCase().includes(typeFilter.toLowerCase())) return false;
      if (zoek) {
        const q = zoek.toLowerCase();
        const blob = `${t.adres ?? ''} ${t.postcode ?? ''} ${t.plaats ?? ''} ${t.wijk ?? ''} ${t.notities ?? ''}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort(activeSort.compare);
  }, [targets, zoek, statusFilter, plaatsFilter, campagneFilter, prioriteitFilter, typeFilter, activeSort]);

  useEffect(() => {
    saveListContext('acquisitie-targets', gefilterdeTargets.map(t => t.id));
  }, [gefilterdeTargets]);
  useEffect(() => {
    saveListContext('acquisitie-campagnes', campagnes.map(c => c.id));
  }, [campagnes]);

  const campagneStats = useMemo(() => {
    const m = new Map<string, { total: number; reacties: number; warm: number; objecten: number }>();
    campagnes.forEach(c => m.set(c.id, { total: 0, reacties: 0, warm: 0, objecten: 0 }));
    targets.forEach(t => {
      if (!t.campagneId) return;
      const s = m.get(t.campagneId); if (!s) return;
      s.total++;
      if (t.status === 'reactie_ontvangen') s.reacties++;
      if (t.status === 'verkoopbereidheid_peilen' || t.status === 'potentiele_verkooppositie') s.warm++;
      if (t.status === 'object_aangemaakt') s.objecten++;
    });
    return m;
  }, [campagnes, targets]);


  return (
    <div className="page-shell-wide">
      <PageHeader
        title="Acquisitie"
        subtitle="Off-market targets en campagnes — vóór een pand aanbod wordt."
        actions={
          tab === 'targets' ? (
            <Button onClick={() => setTargetForm({ open: true, target: null })}>
              <Plus className="h-4 w-4 mr-1.5" /> Nieuwe target
            </Button>
          ) : (
            <Button onClick={() => setCampagneForm({ open: true, campagne: null })}>
              <Plus className="h-4 w-4 mr-1.5" /> Nieuwe campagne
            </Button>
          )
        }
      />

      <div className="flex gap-1 border-b border-border">
        {(['targets', 'campagnes'] as Tab[]).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium -mb-px border-b-2 transition-colors ${
              tab === t ? 'border-accent text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}>
            {t === 'targets' ? `Targets (${targets.length})` : `Campagnes (${campagnes.length})`}
          </button>
        ))}
      </div>

      {tab === 'targets' && (
        <>
          <CrmFilterToolbar search={zoek} onSearch={setZoek} searchLabel="Zoek adres, plaats of notitie…" fields={[
            {id:'status',label:'Status',value:statusFilter,onChange:v=>setStatusFilter(v as AcquisitieStatus|''),options:filterOptions(ACQUISITIE_STATUS_VOLGORDE.map(s=>({value:s,label:ACQUISITIE_STATUS_LABEL[s]})),'Alle statussen')},
            {id:'place',label:'Plaats',value:plaatsFilter,onChange:setPlaatsFilter,kind:'text',options:[]},
            {id:'campaign',label:'Campagne',value:campagneFilter,onChange:setCampagneFilter,options:filterOptions(campagnes.map(c=>({value:c.id,label:c.naam})),'Alle campagnes')},
            {id:'priority',label:'Prioriteit',value:prioriteitFilter,onChange:setPrioriteitFilter,options:filterOptions([1,2,3,4,5].map(p=>({value:String(p),label:`P${p}`})),'Alle prioriteiten')},
            {id:'type',label:'Type',value:typeFilter,onChange:setTypeFilter,kind:'text',options:[]},
            {id:'sort',label:'Sorteren',value:sortValue,defaultValue:'slim',onChange:setSortValue,options:sortOptions}
          ]} />

          <section className="section-card overflow-hidden">
            {laden ? (
              <p className="px-5 py-10 text-sm text-muted-foreground">Laden…</p>
            ) : gefilterdeTargets.length === 0 ? (
              <p className="px-5 py-10 text-sm text-muted-foreground">Geen targets gevonden.</p>
            ) : (
              <div className="divide-y divide-border/70">
                {gefilterdeTargets.map(t => {
                  const rel = t.relatieId ? getRelatieById(t.relatieId) : null;
                  const camp = t.campagneId ? campagnes.find(c => c.id === t.campagneId) : null;
                  const geenActie = !t.volgendeActieDatum && targetIsActief(t);
                  const verlopen = datumVerlopen(t.volgendeActieDatum) && targetIsActief(t);
                  return (
                    <Link key={t.id} to={`/acquisitie/targets/${t.id}`} className="block px-4 sm:px-5 py-3 hover:bg-muted/30 transition-colors">
                      <div className="flex items-start sm:items-center gap-3 flex-col sm:flex-row">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-medium text-foreground truncate">{targetTitel(t)}</p>
                            <AcquisitieStatusBadge status={t.status} />
                            {verlopen ? <GeenActieBadge variant="verlopen" date={t.volgendeActieDatum} /> :
                              geenActie ? <GeenActieBadge /> : null}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 truncate">
                            {t.typeVastgoed ?? '—'}
                            {camp && ` · ${camp.naam}`}
                            {rel && ` · ${getRelatieNaamCompact(rel, contactpersonen)}`}
                            {` · P${t.prioriteit}`}
                          </p>
                        </div>
                        {t.volgendeActieDatum && (
                          <span className="text-xs text-muted-foreground font-mono-data shrink-0">
                            {new Date(t.volgendeActieDatum).toLocaleDateString('nl-NL')}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {tab === 'campagnes' && (
        <section className="section-card overflow-hidden">
          {campagnes.length === 0 ? (
            <p className="px-5 py-10 text-sm text-muted-foreground">Nog geen campagnes.</p>
          ) : (
            <div className="divide-y divide-border/70">
              {campagnes.map(c => {
                const s = campagneStats.get(c.id) ?? { total: 0, reacties: 0, warm: 0, objecten: 0 };
                return (
                  <Link key={c.id} to={`/acquisitie/campagnes/${c.id}`} className="block px-4 sm:px-5 py-3 hover:bg-muted/30 transition-colors">
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground truncate">{c.naam}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {CAMPAGNE_KANAAL_LABEL[c.kanaal]} · {CAMPAGNE_STATUS_LABEL[c.status]}
                          {c.gebied && ` · ${c.gebied}`}
                        </p>
                      </div>
                      <div className="flex gap-3 text-xs text-muted-foreground font-mono-data">
                        <span>{s.total} targets</span>
                        <span>{s.reacties} reacties</span>
                        <span>{s.warm} warm</span>
                        <span>{s.objecten} objecten</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}

      <AcquisitieTargetFormDialog
        open={targetForm.open}
        onOpenChange={(o) => setTargetForm({ open: o, target: o ? targetForm.target : null })}
        target={targetForm.target}
      />
      <AcquisitieCampagneFormDialog
        open={campagneForm.open}
        onOpenChange={(o) => setCampagneForm({ open: o, campagne: o ? campagneForm.campagne : null })}
        campagne={campagneForm.campagne}
      />
    </div>
  );
}
