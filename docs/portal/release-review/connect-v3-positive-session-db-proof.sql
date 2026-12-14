-- Isolated positive/negative session DB proof, no actual provider sign-in.
-- Only uncommitted synthetic auth rows, no credentials, no email, no external calls.
do $test$
declare
 a constant uuid:='de000000-0000-4000-8000-000000009951';
 b constant uuid:='de000000-0000-4000-8000-000000009952';
 sa constant uuid:='de000000-0000-4000-8000-000000009953';
 sb constant uuid:='de000000-0000-4000-8000-000000009954';
 expired constant uuid:='de000000-0000-4000-8000-000000009955';
 issuer constant text:='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1';
 before_users bigint; before_sessions bigint; positives int:=0; negatives int:=0;
begin
 if current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and external_issuer=issuer and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or exists(select 1 from bito_v3_session_review.participants)
 or exists(select 1 from pg_trigger where tgrelid in ('auth.users'::regclass,'auth.sessions'::regclass) and not tgisinternal)
 or exists(select 1 from auth.users where id in (a,b) or email in ('v3-proof-a@example.invalid','v3-proof-b@example.invalid'))
 or exists(select 1 from auth.sessions where id in (sa,sb,expired))
 then raise exception 'Sealed isolated session prerequisites failed';end if;
 select count(*) into before_users from auth.users;
 select count(*) into before_sessions from auth.sessions;
 begin
  -- No password, refresh token, JWT, or external provider action is created.
  insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at,is_anonymous)
   values(a,'authenticated','authenticated','v3-proof-a@example.invalid',now(),now(),now(),false),
         (b,'authenticated','authenticated','v3-proof-b@example.invalid',now(),now(),now(),false);
  insert into auth.sessions(id,user_id,created_at,updated_at,not_after)
   values(sa,a,now(),now(),now()+interval '10 minutes'),
         (sb,b,now(),now(),now()+interval '10 minutes'),
         (expired,a,now(),now(),now()-interval '1 minute');
  insert into bito_v3_session_review.participants(kind,user_id,enabled) values('seller',a,true),('admin',b,true);
  if bito_v3_session_review.session_exists('seller',issuer,a,sa) is distinct from true then raise exception 'Seller valid session rejected';end if;positives:=positives+1;
  if bito_v3_session_review.session_exists('admin',issuer,b,sb) is distinct from true then raise exception 'Admin valid session rejected';end if;positives:=positives+1;
  if bito_v3_session_review.session_exists('seller',issuer,a,sb) is distinct from false then raise exception 'Cross-subject session accepted';end if;negatives:=negatives+1;
  if bito_v3_session_review.session_exists('seller',issuer,b,sb) is distinct from false then raise exception 'Admin accepted as seller';end if;negatives:=negatives+1;
  if bito_v3_session_review.session_exists('admin',issuer,a,sa) is distinct from false then raise exception 'Seller accepted as admin';end if;negatives:=negatives+1;
  if bito_v3_session_review.session_exists('seller','https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1',a,sa) is distinct from false then raise exception 'Default issuer accepted';end if;negatives:=negatives+1;
  if bito_v3_session_review.session_exists('seller',issuer,a,expired) is distinct from false then raise exception 'Expired session accepted';end if;negatives:=negatives+1;
  if bito_v3_session_review.session_exists('seller',issuer,a,null) is distinct from false then raise exception 'Missing session accepted';end if;negatives:=negatives+1;
  update bito_v3_session_review.participants set enabled=false where user_id=a;
  if bito_v3_session_review.session_exists('seller',issuer,a,sa) is distinct from false then raise exception 'Disabled participant accepted';end if;negatives:=negatives+1;
  update bito_v3_session_review.participants set enabled=true where user_id=a;
  update auth.sessions set not_after=now()-interval '1 minute' where id=sa and user_id=a;
  if bito_v3_session_review.session_exists('seller',issuer,a,sa) is distinct from false then raise exception 'Revoked/expired session accepted';end if;negatives:=negatives+1;
  if bito_v3_session_review.session_exists('admin',issuer,b,sb) is distinct from true then raise exception 'Unrelated valid session affected';end if;positives:=positives+1;
  if seller_v3_review.pilot_open() then raise exception 'Runtime opened';end if;
  raise exception using errcode='PZ009',message='Intentional synthetic session rollback';
 exception when sqlstate 'PZ009' then null;
 end;
 if positives<>3 or negatives<>8 or (select count(*) from auth.users)<>before_users or (select count(*) from auth.sessions)<>before_sessions or exists(select 1 from auth.users where id in (a,b)) or exists(select 1 from auth.sessions where id in (sa,sb,expired)) or exists(select 1 from bito_v3_session_review.participants) or seller_v3_review.pilot_open() then raise exception 'Session test or rollback incomplete';end if;
 perform set_config('bito.v3_positive_session_result',jsonb_build_object('status','PASS_ROLLED_BACK','positive',positives,'negative',negatives,'users_restored',true,'sessions_restored',true,'provider_login_tested',false,'runtime_open',false)::text,true);
end $test$;
select current_setting('bito.v3_positive_session_result',true) result;
