/**
 * Offline PostgREST/Supabase simulator voor publieke Vercel-UI-previews.
 * GEEN API-verzoeken. Alle data is fictief en uitsluitend in browser-localStorage.
 * Beperkte demo-functionaliteit, geen productie-CRM en geen echte backendtests.
 */
type Row = Record<string, any>;
type Db = Record<string, Row[]>;
const PREFIX = 'bito.crm.offline-preview.v1';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const now = new Date().toISOString();
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const rid = '00000000-0000-4000-8000-000000000011';
const oid = '00000000-0000-4000-8000-000000000021';

const pipelineId = '00000000-0000-4000-8000-000000000060';
const secondObjectId = '00000000-0000-4000-8000-000000000022';
const demoStages = [
  ['lead','Lead',10], ['gekwalificeerd','Gekwalificeerd',20],
  ['in_voorbereiding','In voorbereiding',30], ['in_verkoop','In verkoop / matching',40],
  ['kandidaten_benaderd','Kandidaten benaderd',50], ['nda_dataroom','NDA / dataroom',60],
  ['bezichtigingen','Bezichtigingen',70], ['biedingen_ontvangen','Biedingen ontvangen',80],
  ['onderhandeling','Onderhandeling',90], ['preferred_bidder','Preferred bidder / exclusiviteit',95],
  ['loi','LOI / intentie',100], ['due_diligence','Due diligence',110],
  ['koopovereenkomst','Koopovereenkomst',120], ['closing','Closing / notaris',130],
  ['afgerond','Afgerond',140], ['afgevallen','Afgevallen',999],
].map(([slug,name,sort_order],i) => ({
  id: '00000000-0000-4000-8000-' + String(100+i).padStart(12,'0'),
  pipeline_id:pipelineId,slug,name,sort_order,is_active:true,is_won:slug==='afgerond',is_lost:slug==='afgevallen',
  color:slug==='afgerond'?'#22c55e':'#64748b',created_at:now,
}));
const demoStageId = (slug:string) => demoStages.find(s=>s.slug===slug)?.id;
const demoBidId = '00000000-0000-4000-8000-000000000071';

// Upgrade existing browser-local demo data without replacing user-created
// records or overwriting explicit values. This never runs against Supabase.
export function enrichCommercialDemo(d: Db): Db {
  if (d.__commercial_demo_v1?.length) return d;
  if (!d.pipelines?.length) d.pipelines = [{id:pipelineId,name:'Object Pipeline',entity_type:'object',is_default:true,is_active:true,created_at:now}];
  if (!d.pipeline_stages?.length && d.pipelines.some(p=>p.id===pipelineId)) d.pipeline_stages = demoStages.map(s=>({...s}));
  const first = d.objecten?.find(o=>o.id===oid);
  const second = d.objecten?.find(o=>o.id===secondObjectId);
  for (const [o,slug,pct,amount] of [[first,'biedingen_ontvangen',2,8000],[second,'in_voorbereiding',1.5,11925]] as const) {
    if (!o) continue;
    if (o.pipeline_stage_id === undefined && d.pipeline_stages?.some(s=>s.id===demoStageId(slug))) {
      o.pipeline_id=pipelineId; o.pipeline_stage_id=demoStageId(slug);
    }
    if (o.verwachte_fee_pct===undefined && o.verwachte_fee_bedrag===undefined) {
      o.verwachte_fee_pct=pct; o.verwachte_fee_bedrag=amount;
    }
  }
  if (!d.biedingen) d.biedingen=[];
  if (first && d.relaties?.some(r=>r.id===rid) && !d.biedingen.some(b=>b.object_id===oid)) {
    d.biedingen.push({id:demoBidId,object_id:oid,relatie_id:rid,bedrag:400000,currency:'EUR',bieddatum:now.slice(0,10),status:'ontvangen',offer_type:'openingsbod',bod_karakter:'formeel',richting:'van_koper',financieringsvoorbehoud:'onbekend',dd_voorbehoud:'onbekend',is_best_offer:true,is_final_offer:false,created_at:now,updated_at:now});
  }
  d.__commercial_demo_v1=[{id:'applied'}];
  return d;
}

// Read-only simulation of the canonical reporting view, computed from the
// current local rows so edits to a fee or deal are reflected on refresh.
function demoFeeReporting(d:Db):Row[] {
  return (d.objecten??[]).filter(o=>o.soft_deleted_at==null).map(o=>{
    const deals=(d.deals??[]).filter(x=>x.object_id===o.id&&x.soft_deleted_at==null);
    const realized=deals.filter(x=>x.closed_at&&x.fase==='afgerond').sort((a,b)=>String(b.closed_at).localeCompare(String(a.closed_at)))[0];
    const stage=d.pipeline_stages?.find(s=>s.id===o.pipeline_stage_id);
    const threshold=d.pipeline_stages?.find(s=>s.pipeline_id===stage?.pipeline_id&&s.slug==='preferred_bidder');
    const active=deals.filter(x=>!x.is_archived);
    const accepted=(d.biedingen??[]).filter(b=>b.object_id===o.id&&b.status==='geaccepteerd').sort((a,b)=>String(b.accepted_at??b.updated_at).localeCompare(String(a.accepted_at??a.updated_at))).map(b=>active.find(x=>x.id===b.deal_id)).find(Boolean);
    const concrete=stage&&threshold&&stage.sort_order>=threshold.sort_order ? (accepted??(active.length===1?active[0]:undefined)) : undefined;
    const deal=realized??concrete;
    const forecast=o.verwachte_fee_bedrag??null;
    return {object_id:o.id,deal_id:deal?.id??null,fee_source:deal?'deal':'object',
      pipeline_fee:realized||o.is_archived?0:deal?deal.commissie_bedrag??0:forecast??0,
      realized_fee:realized?.commissie_bedrag??0,realized_at:realized?.closed_at??null,
      object_forecast_fee_reference:forecast,deal_fee_reference:deal?.commissie_bedrag??null};
  });
}
function seededDb(): Db {
  return {
    user_roles: [{ id: '00000000-0000-4000-8000-000000000031', user_id: USER_ID, role: 'admin' }],
    relaties: [
      { id: rid, bedrijfsnaam: 'Voorbeeld Vastgoedgroep', contactpersoon: 'Demo Contact', type_partij: 'belegger', lead_status: 'actief', regio: ['Noord-Brabant'], asset_classes: ['wonen'], email: 'voorbeeld@example.invalid', created_at: now },
      { id: '00000000-0000-4000-8000-000000000012', bedrijfsnaam: 'Fictieve Ontwikkelaar BV', contactpersoon: 'Testpersoon', type_partij: 'ontwikkelaar', lead_status: 'warm', regio: ['Zuid-Holland'], asset_classes: ['mixed_use'], email: 'test@example.invalid', created_at: now },
    ],
    relatie_contactpersonen: [],
    objecten: [
      { id: oid, objectnaam: 'Voorbeeld woon- en winkelpand', adres: 'Demostraat 12', plaats: 'Voorbeeldstad', provincie: 'Noord-Brabant', type_vastgoed: 'winkels', status: 'beschikbaar', vraagprijs: 450000, huurinkomsten: 42000, verhuurstatus: 'verhuurd', ontwikkelpotentie: true, transformatiepotentie: true, is_archived: false, created_at: now },
      { id: '00000000-0000-4000-8000-000000000022', objectnaam: 'Fictief appartementencomplex', adres: 'Proeflaan 8', plaats: 'Testdorp', provincie: 'Zuid-Holland', type_vastgoed: 'wonen', status: 'te_beoordelen', vraagprijs: 795000, huurinkomsten: 62000, verhuurstatus: 'gedeeltelijk', ontwikkelpotentie: false, transformatiepotentie: false, is_archived: false, created_at: now },
    ],
    taken: [
      { id: '00000000-0000-4000-8000-000000000041', titel: 'Demo-eigenaar terugbellen', type: 'bellen', status: 'open', prioriteit: 'hoog', deadline: tomorrow, relatie_id: rid, created_at: now },
      { id: '00000000-0000-4000-8000-000000000042', titel: 'Fictieve propositie beoordelen', type: 'overig', status: 'open', prioriteit: 'normaal', deadline: tomorrow, object_id: oid, created_at: now },
    ],
    deals: [
      { id: '00000000-0000-4000-8000-000000000051', titel: 'Demo-transactie', relatie_id: rid, object_id: oid, fase: 'interesse', created_at: now },
    ],
    zoekprofielen: [],
    object_huurders: [], object_documenten: [], object_fotos: [], object_huur_metrics: [],
    deal_objecten: [], deal_kandidaten: [], jaar_doelen: [], referentie_objecten: [],
    deal_referenties: [], object_referenties: [], object_pipeline: [], pipelines: [],
    pipeline_stages: [], contact_moments: [],
  };
}

function readDb(): Db {
  if (typeof localStorage === 'undefined') return seededDb();
  try {
    const raw = localStorage.getItem(PREFIX);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Db;
    }
  } catch { /* privévensters met geblokkeerde opslag: gebruik tijdelijke data */ }
  return seededDb();
}

let memoryDb: Db | null = null;
function db(): Db {
  if (!memoryDb) memoryDb = enrichCommercialDemo(readDb());
  return memoryDb;
}
function persist() {
  try { localStorage.setItem(PREFIX, JSON.stringify(db())); }
  catch { /* tijdelijke browsersessie blijft werken */ }
}
function nextId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `offline-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

type Filter = (row: Row) => boolean;
const eqValue = (actual: unknown, expected: unknown) => String(actual ?? '') === String(expected ?? '');

class Query {
  private filters: Filter[] = [];
  private action: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private patch: Row | Row[] | null = null;
  private max: number | null = null;
  private start = 0;
  private end: number | null = null;
  private sortBy: string | null = null;
  private asc = true;
  private singleMode: 'single' | 'maybeSingle' | null = null;

  constructor(private table: string) {}
  select(_columns = '*', _options?: unknown) { return this; }
  insert(value: Row | Row[]) { this.action = 'insert'; this.patch = value; return this; }
  update(value: Row) { this.action = 'update'; this.patch = value; return this; }
  upsert(value: Row | Row[], _options?: unknown) { this.action = 'upsert'; this.patch = value; return this; }
  delete() { this.action = 'delete'; return this; }
  eq(name: string, value: unknown) { this.filters.push(r => eqValue(r[name], value)); return this; }
  neq(name: string, value: unknown) { this.filters.push(r => !eqValue(r[name], value)); return this; }
  is(name: string, value: unknown) { this.filters.push(r => value === null ? r[name] == null : eqValue(r[name], value)); return this; }
  in(name: string, values: unknown[]) { this.filters.push(r => values.some(x => eqValue(r[name], x))); return this; }
  not(name: string, op: string, value: unknown) {
    if (op === 'is' && value === null) this.filters.push(r => r[name] != null);
    else if (op === 'in' && Array.isArray(value)) this.filters.push(r => !value.includes(r[name]));
    else this.filters.push(r => !eqValue(r[name], value));
    return this;
  }
  gt(name: string, value: unknown) { this.filters.push(r => r[name] > (value as any)); return this; }
  gte(name: string, value: unknown) { this.filters.push(r => r[name] >= (value as any)); return this; }
  lt(name: string, value: unknown) { this.filters.push(r => r[name] < (value as any)); return this; }
  lte(name: string, value: unknown) { this.filters.push(r => r[name] <= (value as any)); return this; }
  ilike(name: string, value: string) { const part = value.replace(/%/g, '').toLowerCase(); this.filters.push(r => String(r[name] ?? '').toLowerCase().includes(part)); return this; }
  like(name: string, value: string) { return this.ilike(name, value); }
  contains(name: string, value: unknown) { this.filters.push(r => Array.isArray(r[name]) && Array.isArray(value) && value.every(x => r[name].includes(x))); return this; }
  overlaps(name: string, value: unknown) { this.filters.push(r => Array.isArray(r[name]) && Array.isArray(value) && value.some(x => r[name].includes(x))); return this; }
  match(values: Row) { for (const [k, v] of Object.entries(values)) this.eq(k, v); return this; }
  or(_expression: string) { return this; }
  filter(_column: string, _operator: string, _value: unknown) { return this; }
  order(name: string, options?: { ascending?: boolean }) { this.sortBy = name; this.asc = options?.ascending !== false; return this; }
  limit(count: number) { this.max = count; return this; }
  range(start: number, end: number) { this.start = start; this.end = end + 1; return this; }
  single() { this.singleMode = 'single'; return this; }
  maybeSingle() { this.singleMode = 'maybeSingle'; return this; }
  csv() { return Promise.resolve(''); }
  explain() { return Promise.resolve({ data: null, error: null }); }
  private run() {
    const d = db();
    const rows = this.table === 'object_fee_reporting' ? demoFeeReporting(d) : d[this.table] ?? (d[this.table] = []);
    const matches = (r: Row) => this.filters.every(f => f(r));
    let output: Row[] = [];
    if (this.action === 'select') output = rows.filter(matches);
    if (this.action === 'insert' || this.action === 'upsert') {
      const patches = Array.isArray(this.patch) ? this.patch : [this.patch ?? {}];
      output = patches.map(raw => {
        const entry: Row = { id: nextId(), created_at: new Date().toISOString(), ...raw };
        if (this.action === 'upsert') {
          const idx = rows.findIndex(x => eqValue(x.id, entry.id));
          if (idx >= 0) { rows[idx] = { ...rows[idx], ...entry }; return { ...rows[idx] }; }
        }
        rows.push(entry);
        return { ...entry };
      });
      persist();
    }
    if (this.action === 'update') {
      output = rows.filter(matches).map(row => Object.assign(row, this.patch as Row));
      persist();
    }
    if (this.action === 'delete') {
      output = rows.filter(matches);
      d[this.table] = rows.filter(row => !matches(row));
      persist();
    }
    if (this.sortBy) {
      const key = this.sortBy;
      output = [...output].sort((a, b) => {
        const x = a[key] ?? '';
        const y = b[key] ?? '';
        return (x > y ? 1 : x < y ? -1 : 0) * (this.asc ? 1 : -1);
      });
    }
    const total = output.length;
    output = output.slice(this.start, this.end ?? undefined);
    if (this.max != null) output = output.slice(0, this.max);
    if (this.singleMode) return { data: output[0] ?? null, error: null, count: total, status: 200 };
    return { data: output.map(row => ({ ...row })), error: null, count: total, status: 200 };
  }
  then(onFulfilled: (result: ReturnType<Query['run']>) => unknown, onRejected?: (error: unknown) => unknown) {
    return Promise.resolve(this.run()).then(onFulfilled, onRejected);
  }
}

const USER = {
  id: USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'demo@example.invalid',
  email_confirmed_at: now,
  is_anonymous: false,
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Demo Gebruiker' },
  identities: [],
  created_at: now,
};
const SESSION = {
  access_token: 'offline-demo-token-not-valid-for-any-server',
  refresh_token: 'offline-demo-refresh-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 9999999999,
  user: USER,
};
const unsupported = async () => ({ data: null, error: new Error('Niet beschikbaar in de lokale previewdemo.') });

/** Deze simulator heeft geen verbinding met het internet en geen servergegevens. */
export const offlineDemoClient = {
  from: (table: string) => new Query(table),
  rpc: async (name: string) => {
    if (name === 'genereer_refnummer') return { data: `DEMO-${Date.now()}`, error: null };
    return { data: null, error: null };
  },
  auth: {
    onAuthStateChange: (cb: (event: string, session: typeof SESSION) => void) => {
      queueMicrotask(() => cb('INITIAL_SESSION', SESSION));
      return { data: { subscription: { unsubscribe: () => {} } } };
    },
    getSession: async () => ({ data: { session: SESSION }, error: null }),
    getUser: async () => ({ data: { user: USER }, error: null }),
    getClaims: async () => ({ data: { claims: { sub: USER_ID } }, error: null }),
    signOut: async () => ({ error: null }),
    signInWithPassword: unsupported,
    signInWithPasskey: unsupported,
    signInAnonymously: unsupported,
    signUp: unsupported,
    refreshSession: async () => ({ data: { session: SESSION, user: USER }, error: null }),
  },
  functions: { invoke: unsupported },
  storage: {
    from: (_bucket: string) => ({
      upload: unsupported, download: unsupported, remove: unsupported,
      list: async () => ({ data: [], error: null }),
      createSignedUrl: unsupported,
      createSignedUrls: unsupported,
      getPublicUrl: () => ({ data: { publicUrl: '' } }),
    }),
  },
  channel: () => ({
    on() { return this; },
    subscribe() { return this; },
    unsubscribe: async () => 'ok',
    send: async () => 'ok',
  }),
  removeChannel: async () => 'ok',
  removeAllChannels: async () => [],
  getChannels: () => [],
};
