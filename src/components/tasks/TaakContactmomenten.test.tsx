// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TaakContactmomenten from './TaakContactmomenten';

const { from, eq, order, select } = vi.hoisted(() => ({
  from: vi.fn(), eq: vi.fn(), order: vi.fn(), select: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));

const row = { id: 'cm-1', taak_id: 'task-1', type: 'telefoon', direction: 'uitgaand',
  moment_date: '2026-12-04', title: 'Documentatie besproken',
  description: 'Documentatie besproken', is_system: false };

beforeEach(() => {
  vi.resetAllMocks();
  from.mockReturnValue({ select });
  select.mockReturnValue({ eq });
  eq.mockReturnValue({ eq, order });
  order.mockReturnValueOnce({ order }).mockResolvedValueOnce({ data: [row], error: null });
});
afterEach(cleanup);

describe('Contactmomenten op taakdetail', () => {
  it('leest uitsluitend contactmomenten van deze taak en toont de notitie één keer', async () => {
    render(<TaakContactmomenten taakId="task-1" refreshKey={0}/>);
    expect(await screen.findByText('Documentatie besproken')).toBeTruthy();
    expect(screen.getAllByText('Documentatie besproken')).toHaveLength(1);
    expect(screen.getByText(/Telefoongesprek/)).toBeTruthy();
    expect(from).toHaveBeenCalledWith('contact_moments');
    expect(eq).toHaveBeenCalledWith('taak_id', 'task-1');
    expect(eq).toHaveBeenCalledWith('is_system', false);
  });
  it('herlaadt na taakafronding en toont een nieuwe registratie', async () => {
    const { rerender } = render(<TaakContactmomenten taakId="task-1" refreshKey={0}/>);
    await screen.findByText('Documentatie besproken');
    order.mockReturnValueOnce({ order }).mockResolvedValueOnce({ data: [{ ...row, title: 'Nieuwe notitie', description: null }], error: null });
    rerender(<TaakContactmomenten taakId="task-1" refreshKey={1}/>);
    expect(await screen.findByText('Nieuwe notitie')).toBeTruthy();
    expect(screen.queryByText('Documentatie besproken')).toBeNull();
  });
  it('onderscheidt een laadfout van een werkelijk lege historie en biedt opnieuw proberen', async () => {
    order.mockReset().mockReturnValueOnce({ order }).mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
    render(<TaakContactmomenten taakId="task-1" refreshKey={0}/>);
    expect(await screen.findByRole('alert')).toBeTruthy();
    order.mockReturnValueOnce({ order }).mockResolvedValueOnce({ data: [], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Opnieuw proberen' }));
    await waitFor(() => expect(screen.getByText('Geen contactmomenten bij deze taak geregistreerd.')).toBeTruthy());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
