import { vergelijkCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';
export type PipelineSort = 'priority' | 'newest' | 'nextAction' | 'amount';
export const pipelineSortOptions = (amountLabel: string) => [
  { value: 'priority', label: 'Prioriteit' },
  { value: 'newest', label: 'Nieuwste eerst' },
  { value: 'nextAction', label: 'Volgende actie eerst' },
  { value: 'amount', label: amountLabel },
];
const timestamp = (value?: string | null) => {
  const n = value ? Date.parse(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
export function earliestPipelineDate(values: readonly (string | null | undefined)[]): string | undefined {
  return values.filter((v): v is string => timestamp(v) !== undefined).sort((a,b) => timestamp(a)! - timestamp(b)!)[0];
}
function compareOptional(a: number | undefined, b: number | undefined, direction: 1 | -1) {
  if (a == null || !Number.isFinite(a)) return b == null || !Number.isFinite(b) ? 0 : 1;
  if (b == null || !Number.isFinite(b)) return -1;
  return direction * (a - b);
}
export function comparePipelineRows<T>(sort: PipelineSort, a: T, b: T, get: {
  priority: (row: T) => CommercielePrioriteit | null | undefined;
  created: (row: T) => string | null | undefined;
  action: (row: T) => string | null | undefined;
  amount: (row: T) => number | null | undefined;
}): number {
  const primary = sort === 'newest' ? compareOptional(timestamp(get.created(a)),timestamp(get.created(b)),-1)
    : sort === 'nextAction' ? compareOptional(timestamp(get.action(a)),timestamp(get.action(b)),1)
    : sort === 'amount' ? compareOptional(get.amount(a) ?? undefined,get.amount(b) ?? undefined,-1) : 0;
  return primary || vergelijkCommercielePrioriteit(get.priority(a),get.priority(b));
}
