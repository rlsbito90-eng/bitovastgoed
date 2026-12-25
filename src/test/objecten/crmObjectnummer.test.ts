import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isCrmObjectnummer,
  normalizeCrmObjectnummerQuery,
  objectMatchesCrmSearch,
} from '@/lib/objecten/crmObjectnummer';

describe('CRM-objectnummer', () => {
  it('accepteert uitsluitend het jaarformaat met minimaal drie volgcijfers', () => {
    expect(isCrmObjectnummer('OBJ-2026-001')).toBe(true);
    expect(isCrmObjectnummer('OBJ-2027-001')).toBe(true);
    expect(isCrmObjectnummer('OBJ-2026-999')).toBe(true);
    expect(isCrmObjectnummer('OBJ-2026-1000')).toBe(true);
    expect(isCrmObjectnummer('OBJ-2026-000')).toBe(false);
    expect(isCrmObjectnummer('OBJ-2026-01')).toBe(false);
    expect(isCrmObjectnummer('OBJ-2026-0001')).toBe(false);
    expect(isCrmObjectnummer('OBJ-000001')).toBe(false);
    expect(isCrmObjectnummer('obj-2026-001')).toBe(false);
    expect(isCrmObjectnummer('OBJ-1')).toBe(false);
  });

  it('normaliseert zoekinvoer zonder het opgeslagen nummer te wijzigen', () => {
    expect(normalizeCrmObjectnummerQuery(' obj-2026-123 ')).toBe('OBJ-2026-123');
    expect(normalizeCrmObjectnummerQuery('OBJ - 2026 - 123')).toBe('OBJ-2026-123');
  });

  it('zoekt op objectnummer, titel en plaats', () => {
    const object = {
      crmObjectnummer: 'OBJ-2026-123',
      titel: 'Kantoorpand Stationsstraat',
      plaats: 'Breda',
    };

    expect(objectMatchesCrmSearch(object, 'obj-2026-123')).toBe(true);
    expect(objectMatchesCrmSearch(object, '2026-123')).toBe(true);
    expect(objectMatchesCrmSearch(object, 'OBJ - 2026 - 123')).toBe(true);
    expect(objectMatchesCrmSearch(object, 'OBJ-2027-123')).toBe(false);
    expect(objectMatchesCrmSearch(object, 'Stationsstraat')).toBe(true);
    expect(objectMatchesCrmSearch(object, 'breda')).toBe(true);
    expect(objectMatchesCrmSearch(object, 'Tilburg')).toBe(false);
  });

  it('legt jaarreset, gelijktijdige uitgifte, uitsluiting en onveranderlijkheid vast', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261225160423_crm_objectnummer_jaarformaat.sql'),
      'utf-8',
    );

    expect(sql).toContain("clock_timestamp() at time zone 'Europe/Amsterdam'");
    expect(sql).toContain('on conflict (jaar) do update set laatst_uitgegeven = t.laatst_uitgegeven + 1');
    expect(sql).toContain("where soft_deleted_at is null");
    expect(sql).toContain('bito_objectnummer_private.conversie');
    expect(sql).toContain('crm_objectnummer is immutable');
    expect(sql).toContain('Annual conversion has gaps');
    expect(sql).toContain('Unexpected object mutation during number conversion');
  });

  it('behoudt de oorspronkelijke databasegaranties in de historische migratie', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migration-archive/pre-baseline-snapshot/20260802021000_add_crm_objectnummer.sql'),
      'utf-8',
    );

    expect(sql).toContain('CREATE SEQUENCE IF NOT EXISTS public.crm_objectnummer_seq');
    expect(sql).toContain("'OBJ-' || lpad(nextval('public.crm_objectnummer_seq')::text, 6, '0')");
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS objecten_crm_objectnummer_key');
    expect(sql).toContain('ALTER COLUMN crm_objectnummer SET NOT NULL');
    expect(sql).toContain('objecten_crm_objectnummer_immutable');
    expect(sql).toContain('ORDER BY created_at, id');
  });
});
