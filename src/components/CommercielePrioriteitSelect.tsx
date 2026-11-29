import { useState } from 'react';
import { toast } from 'sonner';
import { COMMERCIELE_PRIORITEITEN, COMMERCIELE_PRIORITEIT_LABELS, effectieveCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';

type Props = { disabled?: boolean; label?: string } & (
  | { volgtObject?: false; waarde?: CommercielePrioriteit; onSave: (waarde: CommercielePrioriteit) => Promise<void> }
  | { volgtObject: true; waarde?: CommercielePrioriteit | null; objectPrioriteit?: CommercielePrioriteit; onSave: (waarde: CommercielePrioriteit | null) => Promise<void> }
);

export default function CommercielePrioriteitSelect(props: Props) {
  const [saving, setSaving] = useState(false);
  const geselecteerd=props.volgtObject?props.waarde??'':effectieveCommercielePrioriteit(props.waarde);
  const save = async (value: CommercielePrioriteit | '') => {
    if (saving || props.disabled || value === geselecteerd) return;
    setSaving(true);
    try {
      if(props.volgtObject)await props.onSave(value||null);
      else if(value)await props.onSave(value);
      else return;
      toast.success('Commerciële prioriteit bijgewerkt');
    } catch {
      toast.error('Prioriteit kon niet worden opgeslagen');
    } finally { setSaving(false); }
  };
  return <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
    <span>{props.label??'Prioriteit'}</span>
    <select aria-label={props.label??'Commerciële prioriteit'} value={geselecteerd}
      disabled={saving || props.disabled}
      className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground"
      onChange={e => void save(e.target.value as CommercielePrioriteit|'')}>
      {props.volgtObject&&<option value="">Volgt object · {COMMERCIELE_PRIORITEIT_LABELS[effectieveCommercielePrioriteit(props.objectPrioriteit)]}</option>}
      {COMMERCIELE_PRIORITEITEN.map(p => <option key={p} value={p}>{COMMERCIELE_PRIORITEIT_LABELS[p]}</option>)}
    </select>
  </label>;
}
