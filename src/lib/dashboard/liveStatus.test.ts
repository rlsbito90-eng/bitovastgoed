import { describe, expect, it } from 'vitest';
import { dashboardSourceStatus, findDashboardDeal } from './liveStatus';

const ready = { coreLoading: false, coreReady: true, planning: 'klaar' as const, bidsLoading: false, bidsError: false, feeLoading: false, feeError: false };
describe('live dashboard data', () => {
  it('only confirms panels whose sources are ready', () => {
    expect(dashboardSourceStatus(ready)).toEqual({ core: 'klaar', fee: 'klaar', work: 'klaar', attention: 'klaar' });
    expect(dashboardSourceStatus({ ...ready, planning: 'fout' })).toEqual({ core: 'klaar', fee: 'klaar', work: 'fout', attention: 'fout' });
    expect(dashboardSourceStatus({ ...ready, bidsError: true }).attention).toBe('fout');
    expect(dashboardSourceStatus({ ...ready, feeError: true }).fee).toBe('fout');
    expect(dashboardSourceStatus({ ...ready, coreReady: false }).work).toBe('fout');
    expect(dashboardSourceStatus({ ...ready, coreLoading: true }).attention).toBe('laden');
    expect(dashboardSourceStatus({ ...ready, feeLoading: true }).fee).toBe('laden');
  });
  it('links only an unambiguous active deal for the same object and buyer', () => {
    const candidate = { objectId: 'obj', relatieId: 'buyer' };
    const exact = { ...candidate, id: 'correct', fase: 'closing' };
    expect(findDashboardDeal(candidate, [exact, { ...exact, id: 'seller', relatieId: 'seller' }, { ...exact, id: 'other', objectId: 'other' }])).toEqual(exact);
    expect(findDashboardDeal(candidate, [exact, { ...exact, id: 'duplicate' }])).toBeUndefined();
    expect(findDashboardDeal(candidate, [{ ...exact, isArchived: true }])).toBeUndefined();
    expect(findDashboardDeal(candidate, [{ ...exact, softDeletedAt: '2026-01-01' }])).toBeUndefined();
    expect(findDashboardDeal(candidate, [{ ...exact, fase: 'afgerond' }])).toBeUndefined();
    expect(findDashboardDeal(candidate, [{ ...exact, fase: 'lead' }])).toBeUndefined();
  });
});
