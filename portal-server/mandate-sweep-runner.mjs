/**
 * Scheduler-independent orchestration. Inject a server-only, least-privilege
 * database adapter. Never expose it as a public route.
 * A fresh run always starts at null so a failed dossier is retried next run.
 */
export async function runMandateSweep(sweepBatch, { batchSize = 100, maxBatches = 100 } = {}) {
  if (typeof sweepBatch !== 'function' || !Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100 ||
      !Number.isInteger(maxBatches) || maxBatches < 1 || maxBatches > 1000) throw new Error('invalid_sweep_configuration');
  let cursor = null, processed = 0, errors = 0, batches = 0;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const result = (status, reason) => ({ status, reason, processed, errors, batches });
  while (batches < maxBatches) {
    let page;
    try { page = await sweepBatch(cursor, batchSize); }
    catch { return result('incomplete', 'database_unavailable'); }
    if (!page || !['ok', 'busy'].includes(page.status) ||
        !Number.isInteger(page.processed) || page.processed < 0 || page.processed > batchSize ||
        !Number.isInteger(page.errors) || page.errors < 0 || page.errors > page.processed) {
      return result('incomplete', 'invalid_response');
    }
    if (page.status === 'busy') return result('incomplete', 'worker_busy');
    const next = page.nextCursor;
    if (next !== null && (typeof next !== 'string' || !uuid.test(next) ||
        (cursor !== null && next.toLowerCase() <= cursor.toLowerCase()) || page.processed !== batchSize)) {
      return result('incomplete', 'invalid_cursor');
    }
    processed += page.processed; errors += page.errors; batches++;
    if (next === null) return errors ? result('incomplete', 'dossier_errors') : result('complete', null);
    cursor = next;
  }
  return result('incomplete', 'batch_limit');
}
