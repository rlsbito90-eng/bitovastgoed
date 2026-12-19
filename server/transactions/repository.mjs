// Internal, parameterised DB port. No connection or runtime permissions created.
// Supply a least-privilege server connection only after separate authorization review;
// never use a browser connection or a general SQL tool.
export function createWireRepository(query){
 async function single(sql,params){
  const result=await query(sql,params);
  if(!Array.isArray(result?.rows)||result.rows.length!==1||!result.rows[0]?.payload)throw new Error('Wire result unavailable');
  return result.rows[0].payload;
 }
 return {
  list(actor,args){return single('select bito_transaction_private.wire_list_v1($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::uuid,$7::integer) as payload',[actor,args.objectId,args.dealId,args.phase,args.search,args.cursor,args.limit]);},
  snapshot(actor,transaction){return single('select bito_transaction_private.wire_snapshot_v1($1::uuid,$2::uuid) as payload',[transaction,actor]);},
  command(actor,transaction,args){return single('select bito_transaction_private.wire_command_v1($1::uuid,$2::uuid,$3::bigint,$4::uuid,$5::text,$6::uuid,$7::timestamptz,$8::text,$9::jsonb) as payload',[transaction,actor,args.revision,args.requestId,args.action,args.subjectId,args.occurredAt,args.evidence,JSON.stringify(args.data)]);}
 };
}
