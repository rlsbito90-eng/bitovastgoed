// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DashboardKengetallen from './DashboardKengetallen';
import DashboardSourceNotice from './DashboardSourceNotice';
import DashboardLopendeTransacties from './DashboardLopendeTransacties';
import type { LopendeTransactie } from '@/lib/dashboard/lopendeTransacties';

describe('live dashboard panels', () => {
  it('does not present unavailable counts or fees as zeros', () => {
    render(<MemoryRouter><DashboardKengetallen aanbodvolume={null} courtage={null} objectenZonderFee={null}
      actieveObjecten={null} gerealiseerdeCourtage={null} gerealiseerdJaar={2026} coreStatus="laden" feeStatus="fout" /></MemoryRouter>);
    expect(screen.getAllByText('—')).toHaveLength(4);
    expect(screen.getAllByText('Niet beschikbaar')).toHaveLength(2);
    expect(screen.getAllByText('Laden…')).toHaveLength(2);
  });
  it('does not claim no tasks when a source has failed', () => {
    render(<DashboardSourceNotice title="Mijn werkzaamheden" status="fout" />);
    expect(screen.getByRole('status').textContent).toContain('niet volledig opgehaald');
    expect(screen.queryByText('Niets gepland voor vandaag.')).toBeNull();
  });
  it('labels the pipeline phase and desired delivery, linking only the supplied deal', () => {
    const row: LopendeTransactie = { objectId: 'object-a', objectTitel: 'Testobject', kandidaatId: 'candidate-a', relatieId: 'buyer',
      koper: 'Koper', fase: 'koopovereenkomst_concept', faseLabel: 'KO concept', gewensteLevering: '2027-01-10', mijlpaal: null,
      volgendeActie: null, objectOpvolging: null, laatsteActiviteit: null, stilDagen: null, laatsteBod: null };
    render(<MemoryRouter><DashboardLopendeTransacties overzicht={{items:[row], totaal:1}} dealFor={() => ({id:'deal-a'})} /></MemoryRouter>);
    expect(screen.getByText('Fase volgens kandidatenpipeline')).toBeTruthy();
    expect(screen.getByText(/gewenste levering/)).toBeTruthy();
    expect(screen.getByRole('link', {name:'Dealdossier'}).getAttribute('href')).toBe('/deals/deal-a');
    expect(screen.queryByText(/notarieel geleverd|financieel afgerond/i)).toBeNull();
  });
});
