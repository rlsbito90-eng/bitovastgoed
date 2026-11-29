/** Commercial priority is deliberately independent of tasks, matching and trajectory. */
export const COMMERCIELE_PRIORITEITEN = ['hoog', 'normaal', 'laag'] as const;
export type CommercielePrioriteit = typeof COMMERCIELE_PRIORITEITEN[number];
export const COMMERCIELE_PRIORITEIT_LABELS: Record<CommercielePrioriteit, string> = {
  hoog: 'Hoog', normaal: 'Normaal', laag: 'Laag',
};
export function isCommercielePrioriteit(value: unknown): value is CommercielePrioriteit {
  return value === 'hoog' || value === 'normaal' || value === 'laag';
}
export function effectieveCommercielePrioriteit(
  override?: CommercielePrioriteit | null,
  objectPrioriteit?: CommercielePrioriteit | null,
): CommercielePrioriteit {
  return isCommercielePrioriteit(override) ? override :
    isCommercielePrioriteit(objectPrioriteit) ? objectPrioriteit : 'normaal';
}
const rang: Record<CommercielePrioriteit, number> = { hoog: 0, normaal: 1, laag: 2 };
export function vergelijkCommercielePrioriteit(
  a?: CommercielePrioriteit | null, b?: CommercielePrioriteit | null,
): number {
  return rang[effectieveCommercielePrioriteit(a)] - rang[effectieveCommercielePrioriteit(b)];
}
