import { useId, useState, type ReactNode } from 'react';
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
  /** Optional dependent options, calculated from uncommitted panel selections. */
  draftOptions?: (draft: Readonly<Record<string, string>>) => readonly { value: string; label: string }[];
  resetFields?: readonly string[];
  kind?: 'text' | 'multi';
  onChange: (value: string) => void;
}
export function filterOptions(values: readonly { value: string; label: string }[], allLabel: string) {
  return [{ value: '', label: allLabel }, ...values];
}
/** String representation for a draft multi-selection, kept out of the domain model. */
export function encodeFilterValues(values: readonly (string|number)[]) { return JSON.stringify(values.map(String)); }
export function decodeFilterValues(value: string): string[] {
  try { const items: unknown=JSON.parse(value); return Array.isArray(items)?items.filter((item):item is string=>typeof item==='string'):[]; }
  catch { return []; }
}
export function isActiveCrmFilter(field: CrmFilterField) {
  return field.value !== (field.defaultValue ?? '');
}

/** Shared compact search/filter pattern. Changes inside the panel are drafts until applied. */
export default function CrmFilterToolbar({ search, onSearch, searchLabel, fields, trailing, compact = false }: {
  search: string;
  onSearch: (value: string) => void;
  searchLabel: string;
  fields: readonly CrmFilterField[];
  trailing?: ReactNode;
  /** Desktop board variant: align search, filters and view controls in one row. */
  compact?: boolean;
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
  const changeDraft = (field: CrmFilterField, value: string) => setDraft(prev => {
    const next={ ...prev, [field.id]: value };
    for(const childId of field.resetFields ?? []) {
      const child=fields.find(candidate=>candidate.id===childId);
      if(child)next[childId]=child.defaultValue??'';
    }
    return next;
  });
  const removeField=(field:CrmFilterField)=>{
    field.onChange(field.defaultValue??'');
    for(const childId of field.resetFields??[]) {
      const child=fields.find(candidate=>candidate.id===childId);
      if(child)child.onChange(child.defaultValue??'');
    }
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
    <div className={compact ? "shrink-0 min-w-0 space-y-1.5" : "min-w-0 space-y-2"} data-crm-filter-toolbar>
      <div className={compact ? "flex min-w-0 flex-wrap items-center gap-1.5" : "flex min-w-0 items-center gap-2"} data-pipeline-toolbar={compact || undefined}>
        <div className={compact ? "relative min-w-[8rem] flex-1 lg:max-w-sm" : "relative min-w-0 flex-1 sm:max-w-md"}>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label={searchLabel} placeholder={searchLabel} value={search}
            onChange={event => onSearch(event.target.value)} className={compact ? "h-11 pl-9 pr-11 sm:h-9" : "h-11 pl-9 pr-11"} />
          {search && <Button aria-label="Zoekopdracht wissen" variant="ghost" size="icon"
            className={compact ? "absolute right-0 top-0 h-11 w-11 sm:h-9 sm:w-9" : "absolute right-0 top-0 h-11 w-11"} onClick={() => onSearch('')}><X className="h-4 w-4" /></Button>}
        </div>
        <Sheet open={open} onOpenChange={setPanelOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" className={compact ? "h-11 shrink-0 gap-1.5 px-2.5 sm:h-9" : "h-11 shrink-0 gap-2 px-3"} aria-label={active.length ? `Filters en sorteren, ${active.length} actief` : 'Filters en sorteren'}>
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
                  {field.kind==='multi'?<span id={id+field.id} className="block text-sm font-medium">{field.label}</span>:<label htmlFor={id + field.id} className="block text-sm font-medium">{field.label}</label>}
                  {field.kind==='multi'?<div role="group" aria-labelledby={id+field.id} className="flex flex-wrap gap-2">
                    {field.options.map(option=>{
                      const values=decodeFilterValues(draft[field.id]??field.value);
                      return <label key={option.value} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-sm">
                        <input type="checkbox" checked={values.includes(option.value)} onChange={()=>changeDraft(field,encodeFilterValues(values.includes(option.value)?values.filter(v=>v!==option.value):[...values,option.value]))} className="h-4 w-4 accent-primary" />{option.label}
                      </label>;
                    })}
                  </div>:field.kind==='text'?<Input id={id+field.id} value={draft[field.id]??field.value} onChange={event=>changeDraft(field,event.target.value)} className="h-11" />:<div className="relative">
                    <select id={id + field.id} value={draft[field.id] ?? field.value}
                      onChange={event => changeDraft(field,event.target.value)}
                      className="h-11 w-full appearance-none truncate rounded-md border border-input bg-background px-3 pr-9 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {(field.draftOptions?.(draft)??field.options).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                    <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  </div>}
                </div>
              ))}
            </div>
            <div className="flex shrink-0 gap-2 border-t border-border pt-3">
              <Button variant="outline" className="h-11" onClick={clearDraft}>Wissen</Button>
              <Button className="h-11 flex-1" onClick={apply}>Toepassen</Button>
            </div>
          </SheetContent>
        </Sheet>
        {compact && trailing ? <div className="min-w-0 basis-full lg:ml-auto lg:basis-auto lg:flex-1">{trailing}</div> : trailing}
      </div>
      {active.length > 0 && <div className={compact ? "flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5" : "flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible"} aria-label="Actieve filters">
        {active.map(field => {
          const label = field.kind==='multi'?field.options.filter(option=>decodeFilterValues(field.value).includes(option.value)).map(option=>option.label).join(', ')||'Geselecteerd':field.kind==='text'?field.value:field.options.find(option => option.value === field.value)?.label ?? 'Geselecteerd';
          return <button type="button" key={field.id} onClick={() => removeField(field)}
            aria-label={`Verwijder filter ${field.label}: ${label}`}
            className="inline-flex min-h-8 max-w-[85vw] shrink-0 items-center gap-1.5 sm:max-w-full rounded-full border border-primary/30 bg-primary/5 px-2.5 text-xs text-foreground hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="truncate">{label}</span><X aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>;
        })}
        {active.length > 1 && <button type="button" className="min-h-8 shrink-0 whitespace-nowrap px-2 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => active.forEach(removeField)}>Alles wissen</button>}
      </div>}
    </div>
  );
}
