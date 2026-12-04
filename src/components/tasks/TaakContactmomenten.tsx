import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  contactMomentFromDb, CONTACT_MOMENT_TYPE_LABELS, CONTACT_MOMENT_TYPE_ICON,
  formatMomentDateTime, type ContactMoment,
} from '@/lib/contactMoments';

type Props = { taakId: string; refreshKey: number };
type Result = { items: ContactMoment[]; error: boolean };

/** Read the canonical contact records by task, independently of the global timeline limit. */
export default function TaakContactmomenten({ taakId, refreshKey }: Props) {
  const [result, setResult] = useState<Result | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setResult(null);
    async function load() {
      try {
        const { data, error } = await supabase.from('contact_moments' as any)
          .select('*').eq('taak_id', taakId).eq('is_system', false)
          .order('moment_date', { ascending: false }).order('created_at', { ascending: false });
        if (error) throw error;
        if (!cancelled) setResult({ items: (data ?? []).map(contactMomentFromDb), error: false });
      } catch {
        if (!cancelled) setResult({ items: [], error: true });
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [taakId, refreshKey, retry]);

  return <section className="mt-5 border-t border-border/65 pt-5" aria-label="Contactmomenten bij deze taak">
    <h2 className="mb-2 text-sm font-semibold text-foreground">Contactmomenten</h2>
    {!result ? <p role="status" className="text-sm text-muted-foreground">Contactmomenten laden…</p> :
      result.error ? <div className="space-y-2">
        <p role="alert" className="text-sm text-destructive">Contactmomenten konden niet worden geladen.</p>
        <button type="button" className="text-sm text-accent underline" onClick={() => setRetry(v => v + 1)}>Opnieuw proberen</button>
      </div> : result.items.length === 0 ?
        <p className="text-sm text-muted-foreground">Geen contactmomenten bij deze taak geregistreerd.</p> :
        <ul className="divide-y divide-border/60">
          {result.items.map(item => {
            const Icon = CONTACT_MOMENT_TYPE_ICON[item.type] ?? CONTACT_MOMENT_TYPE_ICON.algemeen;
            const label = CONTACT_MOMENT_TYPE_LABELS[item.type] ?? 'Contactmoment';
            return <li key={item.id} className="flex items-start gap-3 py-3">
              <Icon className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs text-muted-foreground">{label} · {formatMomentDateTime(item.momentDate, item.momentTime)}</p>
                <p className="text-sm font-medium whitespace-pre-wrap break-words">{item.title || label}</p>
                {item.description && item.description !== item.title && <p className="text-sm whitespace-pre-wrap break-words">{item.description}</p>}
                {item.outcome && <p className="text-sm whitespace-pre-wrap break-words">Uitkomst: {item.outcome}</p>}
              </div>
            </li>;
          })}
        </ul>}
  </section>;
}
