import { useState } from 'react';
import { toast } from 'sonner';
import { COMMERCIELE_PRIORITEITEN, COMMERCIELE_PRIORITEIT_LABELS, effectieveCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';

export default function CommercielePrioriteitSelect({ waarde, onSave, disabled }: {
  waarde?: CommercielePrioriteit;
  onSave: (waarde: CommercielePrioriteit) => Promise<void>;
  disabled?: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const save = async (value: CommercielePrioriteit) => {
    if (saving || disabled || value === effectieveCommercielePrioriteit(waarde)) return;
    setSaving(true);
    try {
      await onSave(value);
      toast.success('Commerciële prioriteit bijgewerkt');
    } catch {
      toast.error('Prioriteit kon niet worden opgeslagen');
    } finally { setSaving(false); }
  };
  return <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
    <span>Prioriteit</span>
    <select aria-label="Commerciële prioriteit" value={effectieveCommercielePrioriteit(waarde)}
      disabled={saving || disabled}
      className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground"
      onChange={e => void save(e.target.value as CommercielePrioriteit)}>
      {COMMERCIELE_PRIORITEITEN.map(p => <option key={p} value={p}>{COMMERCIELE_PRIORITEIT_LABELS[p]}</option>)}
    </select>
  </label>;
}
