\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
do $fixture$
declare a constant uuid:='20000000-0000-4000-8000-000000000193'; admin constant uuid:='00000000-0000-4000-8000-000000000001'; rel constant uuid:='00000000-0000-4000-8000-000000000010'; issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub constant text:='synthetic-replacement-http'; w jsonb; reg jsonb; party jsonb:='{"naam":"synthetic","adres":"Synthetic address","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"synthetic"}';
begin
 insert into bito_portal_private.accounts(id,identity_issuer,identity_subject) values(a,issuer,sub);
 insert into bito_portal_private.access_events(account_id,event_type,account_revision,new_status) values(a,'aanvraag',0,'in_beoordeling');
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 reg:=bito_portal_private.runtime_onboarding_nda(issuer,sub,jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','accountRevision',0,'partij',party,'bevoegd',true,'akkoord',true));
 perform bito_portal_private.runtime_approve_onboarding(admin,jsonb_build_object('accountId',a,'expectedRevision',0,'bewijs',reg->>'bewijs','relatieId',rel,'contactpersoonId',rel,'partij',party,'bevoegdheidGecontroleerd',true,'partijGecontroleerd',true,'referentie','Synthetic manual check'),true);
 if not bito_portal_private.runtime_beoordeel(admin,a,1,'opschorten',null,null,false) then raise exception 'Fixture suspension failed';end if;
 if not bito_portal_private.runtime_beoordeel(admin,a,2,'herbeoordelen',null,null,false) then raise exception 'Fixture reopening failed';end if;
end $fixture$;
commit;
