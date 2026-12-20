import { useId, useState } from 'react';
import { Search, SlidersHorizontal, X, ChevronDown } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';

export interface CrmFilterField {
  id: string;
  label: string;
  value: string;
  defaultValue?: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}
export function filterOptions(values: readonly { value: string; label: string }[], allLabel: string) {
  return [{ value: '', label: allLabel }, ...values];
}
export function isActiveCrmFilter(field: CrmFilterField) {
  return field.value !== (field.defaultValue ?? '');
}

/** Shared compact search/filter pattern. Changes inside the panel are drafts until applied. */
export default function CrmFilterToolbar({ search, onSearch, searchLabel, fields }: {
  search: string;
  onSearch: (value: string) => void;
  searchLabel: string;
  fields: readonly CrmFilterField[];
}) {
  const mobile = useIsMobile();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const active = fields.filter(isActiveCrmFilter);
  const setPanelOpen = (next: boolean) => {
    if (next) setDraft(Object.fromEntries(fields.map(field => [field.id, field.value])));
    setOpen(next);
  };
  const apply = () => {
    fields.forEach(field => {
      const value = draft[field.id] ?? field.value;
      if (value !== field.value) field.onChange(value);
    });
    setOpen(false);
  };
  const clearDraft = () => setDraft(Object.fromEntries(fields.map(field => [field.id, field.defaultValue ?? ''])));
  return (
    <div className="min-w-0 space-y-2" data-crm-filter-toolbar>
      <div className="flex min-w-0 items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label={searchLabel} placeholder={searchLabel} value={search}
            onChange={event => onSearch(event.target.value)} className="h-11 pl-9 pr-11" />
          {search && <Button aria-label="Zoekopdracht wissen" variant="ghost" size="icon"
            className="absolute right-0 top-0 h-11 w-11" onClick={() => onSearch('')}><X className="h-4 w-4" /></Button>}
        </div>
        <Sheet open={open} onOpenChange={setPanelOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" className="h-11 shrink-0 gap-2 px-3" aria-label={active.length ? `Filters en sorteren, ${active.length} actief` : 'Filters en sorteren'}>
              <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
              Filters{active.length > 0 && <span className="rounded-full bg-primary/10 px-1.5 text-xs font-semibold text-primary">{active.length}</span>}
            </Button>
          </SheetTrigger>
          <SheetContent side={mobile ? 'bottom' : 'right'} className="flex max-h-[90dvh] flex-col gap-3 overflow-hidden md:max-h-[100dvh]">
            <SheetHeader>
              <SheetTitle>Filters &amp; sorteren</SheetTitle>
              <SheetDescription>Pas je selectie aan en bekijk de resultaten.</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
              {fields.map(field => (
                <div key={field.id} className="space-y-1.5">
                  <label htmlFor={id + field.id} className="block text-sm font-medium">{field.label}</label>
                  <div className="relative">
                    <select id={id + field.id} value={draft[field.id] ?? field.value}
                      onChange={event => setDraft(prev => ({ ...prev, [field.id]: event.target.value }))}
                      className="h-11 w-full appearance-none truncate rounded-md border border-input bg-background px-3 pr-9 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                    <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex shrink-0 gap-2 border-t border-border pt-3">
              <Button variant="outline" className="h-11" onClick={clearDraft}>Wissen</Button>
              <Button className="h-11 flex-1" onClick={apply}>Toepassen</Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
      {active.length > 0 && <div className="flex flex-wrap items-center gap-1.5" aria-label="Actieve filters">
        {active.map(field => {
          const label = field.options.find(option => option.value === field.value)?.label ?? 'Geselecteerd';
          return <button type="button" key={field.id} onClick={() => field.onChange(field.defaultValue ?? '')}
            aria-label={`Verwijder filter ${field.label}: ${label}`}
            className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-2.5 text-xs text-foreground hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="truncate">{label}</span><X aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>;
        })}
        {active.length > 1 && <button type="button" className="min-h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => active.forEach(field => field.onChange(field.defaultValue ?? ''))}>Alles wissen</button>}
      </div>}
    </div>
  );
}
