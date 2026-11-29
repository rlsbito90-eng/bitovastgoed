\set ON_ERROR_STOP on
begin;
do $$
declare a constant timestamptz:='2026-10-18T10:00:00+02:00'; p constant timestamptz:='2026-10-20T10:00:00+02:00'; v jsonb;
begin
 v:=bito_portal_private.resolve_initial_mandate_period('publicatie',45,a);
 if v->>'start' is not null or v->>'einde' is not null then raise exception 'Invented publication date';end if;
 v:=bito_portal_private.resolve_initial_mandate_period('publicatie',45,a,null,p);
 if (v->>'start')::timestamptz is distinct from p or (v->>'einde')::timestamptz is distinct from '2026-12-04T10:00:00+01:00'::timestamptz then raise exception 'Wrong publication period';end if;
 v:=bito_portal_private.resolve_initial_mandate_period('akkoord',45,a);
 if (v->>'start')::timestamptz is distinct from a or (v->>'einde')::timestamptz is distinct from '2026-12-02T10:00:00+01:00'::timestamptz then raise exception 'Wrong agreement period';end if;
 v:=bito_portal_private.resolve_initial_mandate_period('handmatig',45,a,'2026-10-22');
 if (v->>'start')::timestamptz is distinct from '2026-10-22T00:00:00+02:00'::timestamptz or (v->>'einde')::timestamptz is distinct from '2026-12-06T00:00:00+01:00'::timestamptz then raise exception 'Wrong manual period';end if;
 begin perform bito_portal_private.resolve_initial_mandate_period('handmatig',45,a,'2026-10-17');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'start_before_agreement' then raise;end if;end;
 begin perform bito_portal_private.resolve_initial_mandate_period('handmatig',45,a);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'invalid_mandate_timing' then raise;end if;end;
 begin perform bito_portal_private.resolve_initial_mandate_period('akkoord',45,a,'2026-10-22');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'invalid_mandate_timing' then raise;end if;end;
 if has_function_privilege('authenticated','bito_portal_private.resolve_initial_mandate_period(text,integer,timestamptz,date,timestamptz)','EXECUTE') then raise exception 'Timing policy role boundary';end if;
end $$;
rollback;
select 'PASS: initial mandate timing modes, exact local dates and invalid timing rejection' as result;
