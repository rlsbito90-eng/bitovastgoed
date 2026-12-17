import { describe,it,expect } from 'vitest';
import { dateLabel,money,phaseLabels,transactionListSchema,transactionSnapshotSchema } from './contract';
describe('Transactiebeheer gegevenscontract',()=>{
 it('gebruikt geen fictieve nul voor onbekende bedragen',()=>{expect(money(null)).toBe('—');expect(money(0)).not.toBe('—');});
 it('preserveert een datum zonder fictief tijdstip',()=>{expect(dateLabel('2027-01-31')).toMatch(/31.*jan.*2027/);expect(dateLabel(null)).toBe('—');});
 it('onderscheidt levering van financiële afronding',()=>{expect(phaseLabels.delivered).not.toBe(phaseLabels.financially_closed);});
 it('weigert ongeldige versies en lege snapshots',()=>{expect(transactionListSchema.safeParse({schema_version:2,items:[],next_cursor:null}).success).toBe(false);expect(transactionSnapshotSchema.safeParse({schema_version:1}).success).toBe(false);});
 it('accepteert een echte lege lijst zonder voorbeeldrecords',()=>{expect(transactionListSchema.parse({schema_version:1,items:[],next_cursor:null}).items).toEqual([]);});
});
