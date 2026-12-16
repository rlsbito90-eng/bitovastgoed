// Server-only V3 staging query adapter; no network initialization or credentials.
// Derived from the 32 exact transport/worker statements at 0bfe37a4f078357ee2ab33e2f4673f24e4d89ca7.
// runtime_connection_check is an explicit prerequisite, not an installed function.
// The caller must provide a TLS-verified transaction factory bound to the reviewed staging host.
// Never use this adapter with production or with an arbitrary query endpoint.
const STAGING_REF="omdxaxicsolspjzbsjfb";
const roles=Object.freeze({
  "seller": "bito_v3_seller_exec",
  "admin": "bito_v3_admin_exec",
  "scan": "bito_v3_scan_exec",
  "transfer": "bito_v3_transfer_exec"
});
const catalog={
  "seller": [
    {sql:"select seller_v3_review.seller_legal_registration($1::text,$2::uuid,$3::text,$4::text::jsonb) as result",types:["text","uuid","text","jsonb"]},
    {sql:"select bito_v3_session_review.seller_session_exists($1::uuid,$2::uuid) as allowed",types:["uuid","uuid"]},
    {
      "sql": "select seller_v3_review.request_access($1::text,$2::uuid,$3::text) as result",
      "types": [
        "text",
        "uuid",
        "text"
      ]
    },
    {
      "sql": "select mime,data from seller_v3_review.read_photo($1::text,$2::uuid,$3::text,$4::uuid,$5::uuid)",
      "types": [
        "text",
        "uuid",
        "text",
        "uuid",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.seller_conversation($1::text,$2::uuid,$3::text,$4::uuid) as result",
      "types": [
        "text",
        "uuid",
        "text",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.seller_message($1::text,$2::uuid,$3::text,$4::uuid,$5::uuid,$6::text) as result",
      "types": [
        "text",
        "uuid",
        "text",
        "uuid",
        "uuid",
        "text"
      ]
    },
    {
      "sql": "select seller_v3_review.own_intakes($1::text,$2::uuid,$3::text) as result",
      "types": [
        "text",
        "uuid",
        "text"
      ]
    },
    {
      "sql": "select seller_v3_review.submit_intake($1::text,$2::uuid,$3::text,$4::uuid,$5::text::jsonb) as result",
      "types": [
        "text",
        "uuid",
        "text",
        "uuid",
        "jsonb"
      ]
    },
    {
      "sql": "select seller_v3_review.own_intake_files($1::text,$2::uuid,$3::text,$4::uuid) as result",
      "types": [
        "text",
        "uuid",
        "text",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.upload_intake_file($1::text,$2::uuid,$3::text,$4::uuid,$5::uuid,$6::text,$7::text,$8::text,$9::bytea) as result",
      "types": [
        "text",
        "uuid",
        "text",
        "uuid",
        "uuid",
        "text",
        "text",
        "text",
        "bytea"
      ]
    },
    {
      "sql": "select seller_v3_review.read_dashboard($1::text,$2::uuid,$3::text) as result",
      "types": [
        "text",
        "uuid",
        "text"
      ]
    }
  ],
  "admin": [
    {sql:"select bito_v3_session_review.admin_session_exists($1::uuid,$2::uuid) as allowed",types:["uuid","uuid"]},
    {
      "sql": "select seller_v3_review.admin_state($1::uuid) as result",
      "types": [
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.source_directory($1::uuid) as result",
      "types": [
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.approve_application($1::uuid,$2::text,$3::uuid,$4::uuid,$5::uuid,$6::text) as result",
      "types": [
        "uuid",
        "text",
        "uuid",
        "uuid",
        "uuid",
        "text"
      ]
    },
    {
      "sql": "select seller_v3_review.release_source($1::uuid,$2::uuid,$3::uuid,$4::integer,$5::text::jsonb) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid",
        "integer",
        "jsonb"
      ]
    },
    {
      "sql": "select seller_v3_review.assign_notification($1::uuid,$2::uuid,$3::uuid,$4::boolean) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid",
        "boolean"
      ]
    },
    {
      "sql": "select seller_v3_review.intake_summary($1::uuid) as result",
      "types": [
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.process_intake_new_relation($1::uuid,$2::uuid,$3::uuid,$4::text,$5::uuid) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid",
        "text",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.queue_intake_transfer($1::uuid,$2::uuid,$3::uuid) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.admin_intake_files($1::uuid,$2::uuid) as result",
      "types": [
        "uuid",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.admin_intakes($1::uuid) as result",
      "types": [
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.process_intake($1::uuid,$2::uuid,$3::uuid,$4::text,$5::uuid,$6::uuid,$7::uuid) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid",
        "text",
        "uuid",
        "uuid",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.reject_intake($1::uuid,$2::uuid) as result",
      "types": [
        "uuid",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.admin_inbox($1::uuid,$2::boolean) as result",
      "types": [
        "uuid",
        "boolean"
      ]
    },
    {
      "sql": "select seller_v3_review.admin_conversation($1::uuid,$2::uuid,$3::uuid) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.admin_reply($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid",
        "uuid",
        "text"
      ]
    },
    {
      "sql": "select seller_v3_review.share_update($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid",
        "text",
        "text"
      ]
    },
    {
      "sql": "select seller_v3_review.withdraw_update($1::uuid,$2::uuid,$3::uuid,$4::uuid) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.withdraw($1::uuid,$2::uuid,$3::uuid) as result",
      "types": [
        "uuid",
        "uuid",
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.close_account($1::uuid,$2::uuid,$3::integer,$4::text) as result",
      "types": [
        "uuid",
        "uuid",
        "integer",
        "text"
      ]
    }
  ],
  "scan": [
    {
      "sql": "select * from seller_v3_review.scan_work($1::uuid)",
      "types": [
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.record_scan($1::uuid,$2::text,$3::text,$4::text) as result",
      "types": [
        "uuid",
        "text",
        "text",
        "text"
      ]
    }
  ],
  "transfer": [
    {"sql":"select seller_v3_review.issue_storage_worker_job($1::uuid,$2::uuid) as allowed","types":["uuid","uuid"]},
    {"sql":"select seller_v3_review.revoke_storage_worker_job($1::uuid,$2::uuid) as allowed","types":["uuid","uuid"]},
    {
      "sql": "select * from seller_v3_review.transfer_work($1::uuid)",
      "types": [
        "uuid"
      ]
    },
    {
      "sql": "select seller_v3_review.complete_intake_transfer($1::uuid,$2::text,$3::text) as result",
      "types": [
        "uuid",
        "text",
        "text"
      ]
    }
  ]
};
const identitySQL="select current_user::text as current_role, session_user::text as login_role, current_database() as db";
const boundarySQL="select seller_v3_review.runtime_connection_check($1::text,$2::text) as allowed";
function assertV3Query(kind,statement,values){
 const queue=kind==="scan"?"select file_id from seller_v3_review.pending_scan_jobs()":kind==="transfer"?"select file_id from seller_v3_review.pending_transfer_jobs()":null;
 if(queue!==null&&statement===queue){if(!Array.isArray(values)||values.length!==0)throw Error("Invalid V3 queue arguments");return;}
 const spec=Object.hasOwn(catalog,kind)?catalog[kind].find(x=>x.sql===statement):null;
 if(!spec||!Array.isArray(values)||values.length!==spec.types.length)throw Error("Unsupported V3 statement");
 for(let i=0;i<values.length;i++){
  const t=spec.types[i],v=values[i];
  const nullable=kind==="admin"&&i===values.length-1&&/\.process_intake(?:_new_relation)?\(/.test(statement);
  const ok=t==="uuid"? (nullable&&v===null||typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)):t==="boolean"?typeof v==="boolean":t==="integer"?Number.isInteger(v)&&v>=1&&v<=2147483647:t==="bytea"?v instanceof Uint8Array&&v.byteLength>=12&&v.byteLength<=3*1024*1024:t==="jsonb"||t==="text"?typeof v==="string"&&encodeURIComponent(v).replace(/%[0-9A-F]{2}/g,"x").length<=65536:false;
  if(!ok)throw Error("Invalid V3 parameter");
 }
}
function createV3StagingPort(kind,config,begin){
 if(!Object.hasOwn(roles,kind)||!config||config.environment!=="staging"||config.projectRef!==STAGING_REF||config.loginRole!==`bito_v3_${kind}_login`||typeof begin!=="function")throw Error("Invalid V3 staging connection");
 const login=config.loginRole,role=roles[kind];
 return Object.freeze({async query(statement,values){
  assertV3Query(kind,statement,values);
  return await begin(async conn=>{
   await conn.unsafe("set local statement_timeout = '5s'");
   const before=await conn.unsafe(identitySQL);
   if(before.length!==1||before[0].current_role!==login||before[0].login_role!==login||before[0].db!=="postgres")throw Error("Unexpected V3 login identity");
   await conn.unsafe("set local role "+role);
   const after=await conn.unsafe(identitySQL);
   if(after.length!==1||after[0].current_role!==role||after[0].login_role!==login||after[0].db!=="postgres")throw Error("Unexpected V3 execution identity");
   const boundary=await conn.unsafe(boundarySQL,[STAGING_REF,kind]);
   if(boundary.length!==1||boundary[0].allowed!==true||Object.keys(boundary[0]).length!==1)throw Error("V3 staging runtime closed");
   const rows=await conn.unsafe(statement,values,{prepare:false});
   return {rows};
  });
 }});
}
export {assertV3Query,createV3StagingPort};
