// Generate a schema-only, self-rolling-back compatibility probe from the pinned
// review sources. This tool NEVER connects to a database or installs anything.
// Run at repository root: node docs/portal/release-review/connect-v3-schema-probe.mjs > /tmp/bito-v3-probe.sql
// Execute only on independently verified non-default Connect rehearsal branch
// omdxaxicsolspjzbsjfb. The generated SQL is NOT an installation package.
import {execFileSync} from 'node:child_process';
const sha='84f8e6693e7e108b379f96f7a4883939ab24503e';
const names=["seller-access-rehearsal.sql","seller-sources-rehearsal.sql","seller-conversation-rehearsal.sql","seller-notifications-rehearsal.sql","seller-intake-rehearsal.sql","seller-intake-notifications-rehearsal.sql","seller-intake-files-rehearsal.sql","seller-intake-transfer-rehearsal.sql"];
const parts=names.map(name=>{
 const s=execFileSync('git',['show',sha+':connect-external-v3/'+name],{encoding:'utf8',maxBuffer:1024*1024});
 const guard=s.match(/^do \$\$ begin[\s\S]*?end \$\$;/m);
 if(!guard||!guard[0].includes("current_database()<>'portal_ci'")||!guard[0].includes('seller_v3_fixture'))throw Error('Unrecognized guard '+name);
 const filtered=s.replace(guard[0],'').split('\n').filter(l=>!/^\\set |^create role seller_v3_ci_|^(?:grant |revoke execute ).*seller_v3_ci_/.test(l)).join('\n');
 if(/seller_v3_ci_|seller_v3_fixture|\$bito_probe\$/.test(filtered))throw Error('Unexpected fixture dependency '+name);
 return '-- '+name+'\n'+filtered;
});
const query=`DO $bito_probe$
declare fn_count int; table_count int;
begin
 if current_database()<>'postgres' or to_regnamespace('seller_v3_review') is not null or to_regnamespace('seller_v3_fixture') is not null or not (select count(*)=1 and bool_and(enabled=false and external_issuer is not null) from bito_portal_private.settings) then raise exception 'Closed branch prerequisite failed';end if;
 if exists(select 1 from pg_roles where rolname like 'seller_v3_ci_%') or exists(select 1 from public.notification_events where event_type in ('connect_seller_reply_due','connect_seller_intake_due')) then raise exception 'Unexpected previous pilot state';end if;
 begin
 ${parts.join('\n')}
 select count(*) into fn_count from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review';
 select count(*) into table_count from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and c.relkind='r';
 if fn_count<>61 or table_count<>12 then raise exception 'Unexpected review object inventory';end if;
 if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and c.relkind='r' and not c.relrowsecurity) then raise exception 'RLS missing';end if;
 if exists(select 1 from (values('anon'),('authenticated'),('service_role')) v(role_name) where has_schema_privilege(v.role_name,'seller_v3_review','USAGE')) then raise exception 'Unexpected public schema usage';end if;
 if seller_v3_review.read_dashboard('https://abcdefghijklmnopqrst.supabase.co/auth/v1','00000000-0000-4000-8000-000000000001','probe@example.invalid') is not null then raise exception 'Unexpected external dossier';end if;
 if seller_v3_review.own_intakes('https://abcdefghijklmnopqrst.supabase.co/auth/v1','00000000-0000-4000-8000-000000000001','probe@example.invalid') is distinct from '{"items":[],"meer":false}'::jsonb then raise exception 'Unexpected intake scope';end if;
 raise exception using errcode='PZ001',message='Intentional subtransaction rollback';
 exception when sqlstate 'PZ001' then
 if to_regnamespace('seller_v3_review') is not null then raise exception 'Rollback failed';end if;
 raise notice 'PASS_ROLLED_BACK: % tables, % functions',table_count,fn_count;
 perform set_config('bito.connect_compile_result',jsonb_build_object('status','PASS_ROLLED_BACK','functions',fn_count,'tables',table_count)::text,true);
 end;
end $bito_probe$;
select current_setting('bito.connect_compile_result',true) result,to_regnamespace('seller_v3_review') is null as candidate_absent;`;
process.stdout.write(query+'\n');
