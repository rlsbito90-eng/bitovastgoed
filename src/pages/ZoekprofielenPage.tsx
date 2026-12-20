import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDataStore } from '@/hooks/useDataStore';
import { formatCurrency, ASSET_CLASS_LABELS } from '@/data/mock-data';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import ZoekprofielFormDialog from '@/components/forms/ZoekprofielFormDialog';
import type { Zoekprofiel } from '@/data/mock-data';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import { usePropertyTaxonomie } from '@/hooks/usePropertyTaxonomie';
import { PropertyTypeBadges, SubtypeBadges, DealtypeBadges } from '@/components/TaxonomieBadges';
import { getRelatieNaamCompact } from '@/lib/relatieNaam';
import CrmFilterToolbar, { filterOptions } from '@/components/CrmFilterToolbar';
import { usePipelineViewFilter as useCrmListViewFilter } from '@/hooks/usePipelineViewFilter';
import { useSortPreference } from '@/hooks/useSortPreference';
import { byDate, byNumber, byString, combine } from '@/lib/sorting/comparators';
import { smartZoekprofielCompare } from '@/lib/sorting/urgency';
import type { SortOption } from '@/lib/sorting/types';

export default function ZoekprofielenPage() {
  const { zoekprofielen, getRelatieById, deleteZoekprofiel, contactpersonen } = useDataStore();
  const { propertyTypes, propertySubtypes, dealTypes, subtypesForType } = usePropertyTaxonomie();
  const [zoek, setZoek] = useCrmListViewFilter('search-profiles-list','zoek','');
  const [typeFilter, setTypeFilter] = useCrmListViewFilter<string>('search-profiles-list','typeFilter','');
  const [subtypeFilter, setSubtypeFilter] = useCrmListViewFilter<string>('search-profiles-list','subtypeFilter','');
  const [dealtypeFilter, setDealtypeFilter] = useCrmListViewFilter<string>('search-profiles-list','dealtypeFilter','');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Zoekprofiel | null>(null);

  const sortOptions = useMemo<SortOption<Zoekprofiel>[]>(() => [
    { value: 'slim', label: 'Slimme volgorde', compare: smartZoekprofielCompare() },
    { value: 'nieuwste', label: 'Nieuwste eerst', compare: byDate<Zoekprofiel>(z => (z as any).createdAt ?? z.updatedAt, 'desc') },
    { value: 'gewijzigd', label: 'Laatst gewijzigd', compare: byDate<Zoekprofiel>(z => z.updatedAt, 'desc') },
    { value: 'budget_hl', label: 'Budget hoog-laag', compare: byNumber<Zoekprofiel>(z => z.prijsMax, 'desc') },
    { value: 'budget_lh', label: 'Budget laag-hoog', compare: byNumber<Zoekprofiel>(z => z.prijsMax, 'asc') },
    { value: 'regio', label: 'Regio', compare: byString<Zoekprofiel>(z => z.regio?.[0] ?? '') },
    { value: 'type', label: 'Type vastgoed', compare: combine(byString<Zoekprofiel>(z => (z.propertyTypeIds?.[0] ? (propertyTypes.find(p => p.id === z.propertyTypeIds![0])?.name ?? '') : (z.typeVastgoed?.[0] ?? ''))), byString<Zoekprofiel>(z => z.naam)) },
    { value: 'relatie', label: 'Relatie A-Z', compare: byString<Zoekprofiel>(z => getRelatieById(z.relatieId)?.bedrijfsnaam ?? '') },
  ], [propertyTypes, getRelatieById]);

  const [sortValue, setSortValue] = useSortPreference('zoekprofielen', 'slim', sortOptions.map(o => o.value));
  const activeSort = sortOptions.find(o => o.value === sortValue) ?? sortOptions[0];

  const filtered = useMemo(() => {
    const list = zoekprofielen.filter(z => {
      const rel = getRelatieById(z.relatieId);
      const matchZoek = !zoek
        || z.naam.toLowerCase().includes(zoek.toLowerCase())
        || getRelatieNaamCompact(rel, contactpersonen).toLowerCase().includes(zoek.toLowerCase());
      const ptIds = (z as any).propertyTypeIds as string[] | undefined ?? [];
      const psIds = (z as any).propertySubtypeIds as string[] | undefined ?? [];
      const dtIds = (z as any).dealTypeIds as string[] | undefined ?? [];
      const matchType = !typeFilter || ptIds.includes(typeFilter);
      const matchSub  = !subtypeFilter || psIds.includes(subtypeFilter);
      const matchDeal = !dealtypeFilter || dtIds.includes(dealtypeFilter);
      return matchZoek && matchType && matchSub && matchDeal;
    });
    return [...list].sort(activeSort.compare);
  }, [zoekprofielen, zoek, typeFilter, subtypeFilter, dealtypeFilter, contactpersonen, getRelatieById, activeSort]);

  const beschikbareSubs = typeFilter ? subtypesForType(typeFilter) : propertySubtypes;

  const openNieuw = () => { setEditing(null); setFormOpen(true); };
  const openBewerk = (z: Zoekprofiel) => { setEditing(z); setFormOpen(true); };
  const handleDelete = async (id: string) => {
    try {
      await deleteZoekprofiel(id);
      toast.success('Zoekprofiel verwijderd');
    } catch (err: any) {
      toast.error(`Verwijderen mislukt: ${err.message ?? 'onbekende fout'}`);
    }
  };

  return (
    <div className="page-shell-wide">
      <PageHeader
        title="Zoekprofielen"
        subtitle={`${zoekprofielen.length} zoekprofielen`}
        actions={
          <button onClick={openNieuw} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-accent text-accent-foreground rounded-md hover:bg-accent/90 transition-colors shadow-sm">
            <Plus className="h-4 w-4" /> Nieuw zoekprofiel
          </button>
        }
      />

      <CrmFilterToolbar search={zoek} onSearch={setZoek} searchLabel="Zoek profiel of relatie…" fields={[
        { id:'property',label:'Vastgoedtype',value:typeFilter,onChange:setTypeFilter,resetFields:['subtype'],options:filterOptions(propertyTypes.map(t=>({value:t.id,label:t.name})),'Alle typen vastgoed') },
        { id:'subtype',label:'Subcategorie',value:subtypeFilter,onChange:setSubtypeFilter,options:filterOptions(beschikbareSubs.map(s=>({value:s.id,label:s.name})),'Alle subcategorieën'),draftOptions:d=>filterOptions((d.property?subtypesForType(d.property):propertySubtypes).map(s=>({value:s.id,label:s.name})),'Alle subcategorieën') },
        { id:'deal',label:'Propositie',value:dealtypeFilter,onChange:setDealtypeFilter,options:filterOptions(dealTypes.map(d=>({value:d.id,label:d.name})),'Alle dealtypes') },
        { id:'sort',label:'Sorteren',value:sortValue,defaultValue:'slim',onChange:setSortValue,options:sortOptions }
      ]} />

      {filtered.length === 0 && (
        <div className="section-card p-12 text-center">
          <p className="text-sm text-muted-foreground">
            {zoekprofielen.length === 0
              ? 'Nog geen zoekprofielen aangemaakt. Klik op "Nieuw zoekprofiel" om er een toe te voegen.'
              : 'Geen zoekprofielen gevonden voor deze zoekopdracht.'}
          </p>
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-4">
        {filtered.map(zp => {
          const rel = getRelatieById(zp.relatieId);
          const isActief = zp.status === 'actief';
          return (
            <div
              key={zp.id}
              onClick={() => openBewerk(zp)}
              role="button"
              tabIndex={0}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); openBewerk(zp); } }}
              className="section-card p-5 flex flex-col gap-3.5 min-w-0 cursor-pointer hover:border-primary/40 hover:shadow-sm active:bg-muted/30 transition-all"
            >
              {/* Header: titel mag wrappen, status-badge blijft compact rechts */}
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  {/* break-words ipv truncate — zo wrapt lange titel netjes */}
                  <p className="text-sm font-semibold text-foreground break-words leading-snug">
                    {zp.naam}
                  </p>
                  {rel && (
                    <Link
                      to={`/relaties/${zp.relatieId}`}
                      onClick={e => e.stopPropagation()}
                      className="text-xs text-accent hover:underline break-words inline-block max-w-full mt-0.5"
                    >
                      {getRelatieNaamCompact(rel, contactpersonen)}
                    </Link>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium border rounded-full ${
                    isActief
                      ? 'bg-success/10 text-success border-success/25'
                      : 'bg-muted/60 text-muted-foreground border-border'
                  }`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${isActief ? 'bg-success' : 'bg-muted-foreground/50'}`} />
                    {zp.status}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider bg-muted text-muted-foreground px-1.5 py-0.5 rounded font-mono-data">
                    P{zp.prioriteit}
                  </span>
                </div>
              </div>

              {/* Nieuwe taxonomie: type + subcategorie + dealtype */}
              <div className="space-y-1.5">
                <PropertyTypeBadges
                  ids={(zp as any).propertyTypeIds}
                  fallbackAssetClasses={zp.typeVastgoed}
                  max={3}
                  showEmpty={false}
                />
                <SubtypeBadges ids={(zp as any).propertySubtypeIds} max={3} showEmpty={false} />
                <DealtypeBadges ids={(zp as any).dealTypeIds} max={3} showEmpty={false} />
              </div>

              {/* Details */}
              <div className="text-xs space-y-1.5 hairline pt-3">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">Regio</span>
                  <span className="text-foreground text-right break-words min-w-0">{zp.regio.join(', ') || '—'}</span>
                </div>
                {zp.prijsMax && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">Budget</span>
                    <span className="text-foreground font-mono-data text-right">{formatCurrency(zp.prijsMin)} – {formatCurrency(zp.prijsMax)}</span>
                  </div>
                )}
                {zp.oppervlakteMin && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">Min. opp.</span>
                    <span className="text-foreground font-mono-data text-right">{zp.oppervlakteMin.toLocaleString('nl-NL')} m²</span>
                  </div>
                )}
                {zp.rendementseis && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">Rendement</span>
                    <span className="text-foreground font-mono-data text-right">≥ {zp.rendementseis}%</span>
                  </div>
                )}
                {zp.energielabelMin && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">Energielabel min.</span>
                    <span className="text-foreground font-semibold text-right">{zp.energielabelMin}</span>
                  </div>
                )}
                {zp.waltMin != null && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">WALT min.</span>
                    <span className="text-foreground font-mono-data text-right">{zp.waltMin} jr</span>
                  </div>
                )}
              </div>

              {(zp.ontwikkelPotentie || zp.transformatiePotentie) && (
                <div className="flex flex-wrap gap-1.5">
                  {zp.ontwikkelPotentie && <Badge variant="outline" className="text-[11px]">Ontwikkeling</Badge>}
                  {zp.transformatiePotentie && <Badge variant="outline" className="text-[11px]">Transformatie</Badge>}
                </div>
              )}

              <div className="flex items-center gap-1 hairline pt-3 mt-auto" onClick={e => e.stopPropagation()}>
                <button onClick={() => openBewerk(zp)} className="inline-flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors">
                  <Pencil className="h-3 w-3" /> Bewerken
                </button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <button className="inline-flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors">
                      <Trash2 className="h-3 w-3" /> Verwijder
                    </button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Zoekprofiel verwijderen?</AlertDialogTitle>
                      <AlertDialogDescription>Weet je zeker dat je {zp.naam} wilt verwijderen?</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Annuleren</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleDelete(zp.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Verwijderen</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          );
        })}
      </div>

      <ZoekprofielFormDialog open={formOpen} onOpenChange={setFormOpen} zoekprofiel={editing} />
    </div>
  );
}
