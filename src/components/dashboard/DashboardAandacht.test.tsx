// @vitest-environment jsdom
import type React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AandachtItem } from '@/lib/dashboard/aandacht';
import DashboardAandacht, { bodRegel, taakTitelVoor } from './DashboardAandacht';

const item = (id: string, over: Partial<AandachtItem> = {}): AandachtItem => ({
  objectId: id, titel: `Object ${id}`, signaal: 'geen_activiteit', label: '16 dagen geen activiteit',
  toelichting: 'Geen betekenisvolle opvolging geregistreerd', volgendeActie: 'kandidaat benaderen',
  extraSignalen: 0, overigeSignalen: [], dagenStil: 16, ...over,
});
const renderA = (props: Partial<React.ComponentProps<typeof DashboardAandacht>> = {}) =>
  render(<MemoryRouter><DashboardAandacht overzicht={{ items: [], onHold: [] }} {...props} /></MemoryRouter>);

describe('DashboardAandacht', () => {
  it('toont per object titel, signaal, toelichting en volgende actie, met link naar het object', () => {
    renderA({ overzicht: { items: [item('A', { signaal: 'open_bieding', label: 'Open bieding', toelichting: 'Ontvangen bod, reactie verkoper nodig', volgendeActie: 'verkoper opvolgen' })], onHold: [] } });
    expect(screen.getByText('Aandacht nodig')).toBeTruthy();
    expect(screen.getByText('Object A')).toBeTruthy();
    expect(screen.getByText('Open bieding')).toBeTruthy();
    expect(screen.getByText('Ontvangen bod, reactie verkoper nodig')).toBeTruthy();
    expect(screen.getByText('Volgende actie:', { exact: false })).toBeTruthy();
    expect(screen.getByText('verkoper opvolgen')).toBeTruthy();
    expect(screen.getByText('Object A').closest('a')?.getAttribute('href')).toBe('/objecten/A');
  });

  it('toelichting is standaard verborgen en toegankelijk via Details', () => {
    renderA({ overzicht: { items: [item('A')], onHold: [] } });
    const details = screen.getByRole('button', { name: 'Details voor Object A' });
    const uitleg = screen.getByText('Geen betekenisvolle opvolging geregistreerd');
    expect(uitleg.hidden).toBe(true);
    fireEvent.click(details);
    expect(uitleg.hidden).toBe(false);
    expect(details.getAttribute('aria-expanded')).toBe('true');
  });

  it('extra signalen achter +n zijn ook zonder hover (mobiel) te openen', () => {
    renderA({ overzicht: { items: [item('A', { extraSignalen: 1, overigeSignalen: ['Geen kandidaat'] })], onHold: [] } });
    const knop = screen.getByRole('button', { name: '1 ander signaal: Geen kandidaat' });
    expect(knop.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('aandacht-extra')).toBeNull();
    fireEvent.click(knop);
    expect(knop.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('aandacht-extra').textContent).toBe('Ook: Geen kandidaat');
  });

  it('toont bekende bodgegevens en laat onbekende weg', () => {
    renderA({ overzicht: { items: [item('A', { signaal: 'open_bieding', label: 'Open bieding', bod: { bedrag: 1250000, relatieId: 'r', partij: 'Beleggings BV', bieddatum: '2026-11-05', geldigTot: null } })], onHold: [] } });
    const regel = screen.getByTestId('aandacht-bod').textContent ?? '';
    expect(regel).toContain('1.250.000');
    expect(regel).toContain('Beleggings BV');
    expect(regel).toContain('bod 5 nov');
    expect(regel).not.toContain('geldig tot');
    expect(bodRegel({ bedrag: null, relatieId: null, partij: null, bieddatum: null, geldigTot: null })).toBeNull();
  });


  it('toont een bod met verstreken geldigheid duidelijk, zonder de geldigheid te interpreteren als definitieve afwijzing', () => {
    renderA({ overzicht: { items: [item('A', {
      signaal: 'bieding_geldigheid_verstreken',
      label: 'Geldigheid bod verstreken',
      toelichting: 'Geldigheidsdatum verstreken op 3 nov; bod staat nog open in CRM',
      volgendeActie: 'geldigheid bod en actuele status bevestigen',
      bod: { bedrag: 950_000, relatieId: 'r', partij: 'Bieder', bieddatum: '2026-11-01', geldigTot: '2026-11-03' },
    })], onHold: [] } });
    expect(screen.getByText('Geldigheid bod verstreken')).toBeTruthy();
    expect(screen.getByText('geldigheid bod en actuele status bevestigen')).toBeTruthy();
    expect(screen.getByTestId('aandacht-bod').textContent).toContain('geldig tot 3 nov');
  });

  it('toont achterstallige kandidaatopvolging met concrete vervolgstap en objectlink', () => {
    renderA({ overzicht: { items: [item('A', {
      signaal: 'opvolging_kandidaat_achterstallig',
      label: 'Opvolging kandidaat achterstallig',
      toelichting: 'Openstaande vervolgactie voor Investeerder A sinds 5 nov',
      volgendeActie: 'Terugbellen (achterstallig sinds 5 nov)',
    })], onHold: [] } });
    expect(screen.getByText('Opvolging kandidaat achterstallig')).toBeTruthy();
    expect(screen.getByText('Terugbellen (achterstallig sinds 5 nov)')).toBeTruthy();
    expect(screen.getByText('Object A').closest('a')?.getAttribute('href')).toBe('/objecten/A');
  });

  it('toont er maximaal 5 en kan de rest uitklappen', () => {
    renderA({ overzicht: { items: Array.from({ length: 7 }, (_, i) => item(`O${i}`)), onHold: [] } });
    expect(screen.getAllByTestId('aandacht-regel')).toHaveLength(5);
    fireEvent.click(screen.getByText('Toon alle (7)'));
    expect(screen.getAllByTestId('aandacht-regel')).toHaveLength(7);
  });

  it('on hold staat apart en ingeklapt', () => {
    renderA({ overzicht: { items: [], onHold: [item('H', { signaal: 'on_hold', label: 'On hold' })] } });
    expect(screen.queryByTestId('aandacht-on-hold')).toBeNull();
    fireEvent.click(screen.getByText('On hold (1)'));
    expect(screen.getByTestId('aandacht-on-hold')).toBeTruthy();
  });

  it('plannen geeft het object door', () => {
    const onPlan = vi.fn();
    renderA({ overzicht: { items: [item('A')], onHold: [] }, onPlanOpvolging: onPlan });
    fireEvent.click(screen.getByLabelText('Opvolging plannen voor Object A'));
    expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ objectId: 'A' }));
  });

  it('lege staat, laadstatus en foutmelding', () => {
    const { unmount } = renderA();
    expect(screen.getByText('Geen objecten die nu aandacht vragen')).toBeTruthy();
    unmount();
    const r = renderA({ overzicht: { items: [item('A')], onHold: [] }, status: 'laden' });
    expect(screen.getByText('Biedingen laden…')).toBeTruthy();
    expect(screen.queryByTestId('aandacht-regel')).toBeNull();
    r.unmount();
    renderA({ overzicht: { items: [item('A')], onHold: [] }, status: 'fout' });
    expect(screen.getByTestId('aandacht-fout')).toBeTruthy();
  });

  it('taaktitel: vervolgstap met hoofdletter, zonder planningstoevoeging', () => {
    expect(taakTitelVoor(item('A'))).toBe('Kandidaat benaderen');
    expect(taakTitelVoor(item('A', { volgendeActie: 'Bellen (achterstallig sinds 3 nov)' }))).toBe('Bellen');
    expect(taakTitelVoor(item('A', { volgendeActie: 'Contract (deadline verstreken op 4 nov)' }))).toBe('Contract');
  });
});
