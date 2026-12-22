import type { Complete, PipelineObject, PipelineStage } from './dashboardV2Projection';

export type ReadResult = { data: unknown; count: number | null; error: unknown };
type Row = Record<string, unknown>;
export type DashboardObjectRow = PipelineObject & { vraagprijs: number | null; parentObjectId: string | null };
export type FeeProjection = { version: 1; year: number; throughMonth: number; expectedCents: number; realizedCents: number | null; monthlyCents: number[] | null; realizedMissing: number; activeWithoutFee: number };
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 256 && v === v.trim();
const row = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const nullableId = (v: unknown): v is string | null => v === null || id(v);

/** Same-response exact count: never infer completeness from a page length.
 * A PostgREST max-row cap or missing count is a source failure, not zero. */
function exact(read: ReadResult | null, key: string): Row[] | null {
  if (!read || read.error || !Array.isArray(read.data) || !Number.isSafeInteger(read.count) ||
      read.count! < 0 || read.count! > 100_000 || read.data.length !== read.count ||
      !read.data.every(r => row(r) && id(r[key]))) return null;
  const rows = read.data as Row[];
  return new Set(rows.map(r => r[key])).size === rows.length ? rows : null;
}

/** Monetary values from the canonical numeric columns, rejecting malformed or
 * negative numbers. Round decimal digits to cents without binary floating summation. */
function cents(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  const m = /^(\d+)(?:\.(\d+))?$/.exec(String(value));
  if (!m) return null;
  const fraction = (m[2] ?? '').padEnd(3, '0');
  if (m[1].length > 13) return null;
  const amount = Number(m[1]) * 100 + Number(fraction.slice(0,2)) + (Number(fraction[2]) >= 5 ? 1 : 0);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

export function parseDashboardObjects(read: ReadResult | null): Complete<DashboardObjectRow> | null {
  const records = exact(read,'id');
  if (!records) return null;
  const rows: DashboardObjectRow[] = [];
  for (const r of records) {
    if (!id(r.id) || typeof r.is_archived !== 'boolean' || r.soft_deleted_at !== null ||
        !nullableId(r.pipeline_stage_id) || !nullableId(r.parent_object_id)) return null;
    const price = r.vraagprijs === null ? null : cents(r.vraagprijs);
    if (r.vraagprijs !== null && price === null) return null;
    rows.push({id:r.id,isArchived:r.is_archived,softDeletedAt:null,pipelineStageId:r.pipeline_stage_id,
      ...(Object.prototype.hasOwnProperty.call(r,'commercial_pipeline_lane')?{commercialPipelineLane:typeof r.commercial_pipeline_lane==='string'?r.commercial_pipeline_lane:null}:{}),...(typeof r.status==='string'?{status:r.status}:{}),...(Object.prototype.hasOwnProperty.call(r,'archived_at')?{archivedAt:typeof r.archived_at==='string'?r.archived_at:null}:{}),parentObjectId:r.parent_object_id,vraagprijs:price === null ? null : price/100});
  }
  return {rows, exactCount:records.length};
}

/** Scope to the configured default object pipeline; only the single active
 * object pipeline may serve as fallback, never an arbitrary first of many. */
export function parseDashboardStages(definitions: ReadResult | null, stages: ReadResult | null): Complete<PipelineStage> | null {
  const defs = exact(definitions,'id'), allStages = exact(stages,'id');
  if (!defs || !allStages ||
      !defs.every(r=>typeof r.entity_type==='string' && r.is_active===true && typeof r.is_default==='boolean') ||
      !allStages.every(r=>id(r.pipeline_id) && typeof r.name==='string' && Number.isSafeInteger(r.sort_order) &&
        r.is_active===true && typeof r.is_lost==='boolean')) return null;
  const candidates = defs.filter(r=>r.entity_type==='object');
  const defaults = candidates.filter(r=>r.is_default===true);
  const selected = defaults.length===1 ? defaults[0] : defaults.length===0 && candidates.length===1 ? candidates[0] : null;
  if (!selected) return null;
  // This subset count derives only from the already-proven full stage read.
  const scoped = allStages.filter(s=>s.pipeline_id===selected.id).map(s=>({
    id:s.id as string,name:s.name as string,sortOrder:s.sort_order as number,isActive:true,isLost:s.is_lost as boolean,...(typeof s.slug==='string'?{slug:s.slug}:{}),...(typeof s.is_won==='boolean'?{isWon:s.is_won}:{}),
  }));
  return {rows:scoped,exactCount:scoped.length};
}

const dutchMonth = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit'});
function validTimestamp(value:string): Date|null {
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if(!match)return null;
  const [y,m,d,h,min,sec]=match.slice(1).map(Number);
  if(y<1900||y>9999||m<1||m>12||d<1||d>new Date(Date.UTC(y,m,0)).getUTCDate()||h>23||min>59||sec>59)return null;
  const result=new Date(value);
  return Number.isFinite(result.getTime())?result:null;
}
function calendar(date: Date): {year:number;month:number} {
  const parts=dutchMonth.formatToParts(date);
  return {year:Number(parts.find(p=>p.type==='year')?.value), month:Number(parts.find(p=>p.type==='month')?.value)};
}

/** Read the existing one-row-per-object fee view, including archived objects.
 * Require exact ID coverage against the complete nondeleted object read.
 * Realized is CRM-closed-won, explicitly NOT received/paid. */
export function projectDashboardFees(objects: Complete<DashboardObjectRow> | null, read: ReadResult | null, now: Date): FeeProjection | null {
  if (!objects || !Number.isFinite(now.getTime()) || objects.rows.length!==objects.exactCount ||
      new Set(objects.rows.map(o=>o.id)).size!==objects.rows.length) return null;
  const rows=exact(read,'object_id');
  if(!rows || rows.length!==objects.exactCount) return null;
  const byId=new Map(objects.rows.map(o=>[o.id,o]));
  const {year,month:throughMonth}=calendar(now);
  const monthlyCents=Array<number>(12).fill(0);
  let expectedCents=0, realizedCents=0, activeWithoutFee=0,realizedMissing=0;
  for(const r of rows){
    if(!id(r.object_id) || !byId.has(r.object_id) || (r.fee_source!=='object' && r.fee_source!=='deal')) return null;
    const pipeline=cents(r.pipeline_fee), realized=cents(r.realized_fee);
    if(pipeline===null || realized===null || (pipeline>0 && realized>0)) return null;
    const o=byId.get(r.object_id)!;
    if(!o.isArchived && pipeline===0) activeWithoutFee++;
    expectedCents+=pipeline;
    if(r.realized_at!==null){
      if(typeof r.realized_at!=='string' || r.fee_source!=='deal' || pipeline!==0) return null;
      const date=validTimestamp(r.realized_at);
      if(!date || date.getTime()>now.getTime()) return null;
      const period=calendar(date);
      if(r.deal_fee_reference!==null && cents(r.deal_fee_reference)!==realized)return null;
      if(r.deal_fee_reference===null && realized!==0)return null;
      if(period.year===year){
        if(r.deal_fee_reference===null)realizedMissing++;
        else {monthlyCents[period.month-1]+=realized;realizedCents+=realized;}
      }
    } else if(realized!==0) return null;
    if(!Number.isSafeInteger(expectedCents)||!Number.isSafeInteger(realizedCents))return null;
  }
  return {version:1,year,throughMonth,expectedCents,realizedCents:realizedMissing?null:realizedCents,monthlyCents:realizedMissing?null:monthlyCents,realizedMissing,activeWithoutFee};
}
